// "Pembagi sinyal" radio: mengambil lagu dari Google Drive SATU kali, menyimpannya di cache
// Cloudflare, lalu membagikannya ke semua pendengar. Drive hanya melihat sedikit permintaan.
//
// Alamat pakai:  /api/audio?id=<ID file Drive>
// Butuh variabel rahasia di Cloudflare: DRIVE_API_KEY (kunci API Google, hanya untuk Drive API)

const DB = 'https://luvia-studio-tv-default-rtdb.firebaseio.com';
const BATAS_BYTE = 30 * 1024 * 1024;           // lagu lebih besar dari ini ditolak
const izinCache = new Map();                    // id -> { ok, mime, sampai }

function teks(pesan, status) {
    return new Response(pesan, { status: status, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
}

// Hanya file yang terdaftar di radio_tracks yang boleh lewat (supaya situsmu tidak jadi "perantara" file orang lain)
async function lagu_terdaftar(id) {
    const sekarang = Date.now();
    const c = izinCache.get(id);
    if (c && c.sampai > sekarang) return c;
    let hasil = { ok: false, mime: '', sampai: sekarang + 60 * 1000 };
    try {
        let d = null;
        const r = await fetch(DB + '/radio_tracks/' + encodeURIComponent(id) + '.json');
        if (r.ok) d = await r.json();
        // Bukan lagu? Cari di daftar putar jeda
        if (!(d && d.src === 'drive')) {
            const rj = await fetch(DB + '/radio_jeda/daftar.json');
            if (rj.ok) d = Object.values((await rj.json()) || {}).find(x => x && x.src === 'drive' && x.driveId === id) || null;
        }
        if (d && d.src === 'drive') hasil = { ok: true, mime: String(d.mime || ''), sampai: sekarang + 10 * 60 * 1000 };
    } catch (e) { /* biarkan ditolak */ }
    if (izinCache.size > 500) izinCache.clear();
    izinCache.set(id, hasil);
    return hasil;
}

function jenisAudio(mime, dariDrive) {
    const m = (mime || '').toLowerCase();
    if (/^audio\/[a-z0-9.+-]+$/.test(m)) return m;
    const d = (dariDrive || '').toLowerCase();
    if (/^audio\/[a-z0-9.+-]+$/.test(d)) return d;
    return 'audio/mpeg';
}

// Memotong isi sesuai header Range (dipakai kalau cache tidak mengurus Range sendiri)
function jawabRange(buf, range, header) {
    const total = buf.byteLength;
    const m = /^bytes=(\d*)-(\d*)$/.exec(range || '');
    if (!m || (m[1] === '' && m[2] === '')) return new Response(buf, { status: 200, headers: header });
    let awal, akhir;
    if (m[1] === '') { awal = Math.max(0, total - parseInt(m[2], 10)); akhir = total - 1; }
    else { awal = parseInt(m[1], 10); akhir = m[2] === '' ? total - 1 : Math.min(parseInt(m[2], 10), total - 1); }
    if (awal >= total || awal > akhir) {
        return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */' + total } });
    }
    const h = new Headers(header);
    h.set('Content-Range', 'bytes ' + awal + '-' + akhir + '/' + total);
    h.set('Content-Length', String(akhir - awal + 1));
    return new Response(buf.slice(awal, akhir + 1), { status: 206, headers: h });
}

async function layani(context) {
    const { request, env } = context;
    const url = new URL(request.url);
    const id = url.searchParams.get('id') || '';
    if (!/^[A-Za-z0-9_-]{10,100}$/.test(id)) return teks('ID lagu tidak sah', 400);
    if (!env.DRIVE_API_KEY) return teks('DRIVE_API_KEY belum dipasang di setelan Cloudflare', 500);

    const izin = await lagu_terdaftar(id);
    if (!izin.ok) return teks('Lagu tidak terdaftar', 404);

    const cache = (typeof caches !== 'undefined') ? caches.default : null;
    const kunciCache = new Request(url.origin + '/api/audio?id=' + id, { method: 'GET' });
    const range = request.headers.get('Range');

    // 1) Sudah ada di cache? Langsung bagikan.
    if (cache) {
        try {
            const adaRange = !!range;
            const hit = await cache.match(adaRange ? new Request(kunciCache.url, { headers: { Range: range } }) : kunciCache);
            if (hit) {
                if (!adaRange || hit.status === 206 || hit.status === 416) return hit;
                const buf = await hit.arrayBuffer();
                return jawabRange(buf, range, hit.headers);
            }
        } catch (e) { /* cache bermasalah: lanjut ambil dari Drive */ }
    }

    // 2) Belum ada: ambil utuh dari Drive (satu kali)
    let r;
    try {
        r = await fetch('https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(id) + '?alt=media&key=' + encodeURIComponent(env.DRIVE_API_KEY));
    } catch (e) {
        return teks('Gagal menghubungi Google Drive', 502);
    }
    if (!r.ok) {
        const kode = r.status === 404 ? 404 : (r.status === 403 || r.status === 429 ? 503 : 502);
        return teks('Google Drive menjawab kode ' + r.status, kode);
    }
    const panjang = Number(r.headers.get('Content-Length') || 0);
    if (panjang > BATAS_BYTE) return teks('File terlalu besar', 413);
    const buf = await r.arrayBuffer();
    if (buf.byteLength > BATAS_BYTE || buf.byteLength === 0) return teks('File tidak sesuai', 502);

    const header = new Headers({
        'Content-Type': jenisAudio(izin.mime, r.headers.get('Content-Type')),
        'Content-Length': String(buf.byteLength),
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'public, max-age=86400',
        'X-Content-Type-Options': 'nosniff'
    });
    if (cache) {
        try { context.waitUntil(cache.put(kunciCache, new Response(buf, { status: 200, headers: header }))); } catch (e) { /* abaikan */ }
    }
    return range ? jawabRange(buf, range, header) : new Response(buf, { status: 200, headers: header });
}

// Browser pendengar tidak perlu menyimpan lagu (cache di server Cloudflare tetap dipakai)
export async function onRequestGet(context) {
    const r = await layani(context);
    const h = new Headers(r.headers);
    h.set('Cache-Control', 'no-store');
    return new Response(r.body, { status: r.status, headers: h });
}
