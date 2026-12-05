// Penyimpanan lagu di Cloudflare KV (gratis, tanpa kartu).
//   PUT    /api/kv?id=ID   upload (khusus admin)
//   DELETE /api/kv?id=ID   hapus  (khusus admin)
//   GET    /api/kv?id=ID   putar  (siapa saja, hanya lagu yang terdaftar di radio_tracks)
// Butuh "binding" KV bernama RADIO_KV di setelan Pages (lihat PANDUAN).
// Batas gratis KV: 1 GB total, 25 MiB per file, 1.000 tulis/hari, 1.000 hapus/hari, 100.000 baca/hari.

const DB = 'https://luvia-studio-tv-default-rtdb.firebaseio.com';
const FIREBASE_WEB_KEY = 'AIzaSyDQfY4Q3ulm0NOZyzSdbzYb53SNCFCZrj0';
const BATAS_BYTE = 24 * 1024 * 1024;           // sedikit di bawah batas 25 MiB milik KV
const izinCache = new Map();

function teks(pesan, status) {
    return new Response(pesan, { status: status, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
}

async function periksaAdmin(request, env) {
    if (!env.ADMIN_UID) return { status: 500, pesan: 'ADMIN_UID belum dipasang di setelan Cloudflare' };
    const m = (request.headers.get('Authorization') || '').match(/^Bearer (.+)$/);
    if (!m) return { status: 401, pesan: 'Login admin diperlukan' };
    let r;
    try {
        r = await fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + FIREBASE_WEB_KEY, {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken: m[1] })
        });
    } catch (e) { return { status: 502, pesan: 'Gagal menghubungi layanan login' }; }
    if (!r.ok) return { status: 401, pesan: 'Sesi tidak sah. Silakan login lagi' };
    const data = await r.json().catch(() => null);
    const akun = data && data.users && data.users[0];
    if (!akun || akun.localId !== env.ADMIN_UID || akun.disabled) return { status: 403, pesan: 'Akun ini bukan admin' };
    return null;
}

async function lagu_terdaftar(id) {
    const sekarang = Date.now();
    const c = izinCache.get(id);
    if (c && c.sampai > sekarang) return c;
    let hasil = { ok: false, mime: '', sampai: sekarang + 60 * 1000 };
    try {
        const r = await fetch(DB + '/radio_tracks/' + encodeURIComponent(id) + '.json');
        if (r.ok) {
            const d = await r.json();
            if (d && d.src === 'kv') hasil = { ok: true, mime: String(d.mime || ''), sampai: sekarang + 10 * 60 * 1000 };
        }
    } catch (e) { /* ditolak */ }
    if (izinCache.size > 500) izinCache.clear();
    izinCache.set(id, hasil);
    return hasil;
}

function jawabRange(buf, range, header) {
    const total = buf.byteLength;
    const m = /^bytes=(\d*)-(\d*)$/.exec(range || '');
    if (!m || (m[1] === '' && m[2] === '')) return new Response(buf, { status: 200, headers: header });
    let awal, akhir;
    if (m[1] === '') { awal = Math.max(0, total - parseInt(m[2], 10)); akhir = total - 1; }
    else { awal = parseInt(m[1], 10); akhir = m[2] === '' ? total - 1 : Math.min(parseInt(m[2], 10), total - 1); }
    if (awal >= total || awal > akhir) return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */' + total } });
    const h = new Headers(header);
    h.set('Content-Range', 'bytes ' + awal + '-' + akhir + '/' + total);
    h.set('Content-Length', String(akhir - awal + 1));
    return new Response(buf.slice(awal, akhir + 1), { status: 206, headers: h });
}

function idSah(id) { return /^[a-z0-9]{8,40}$/.test(id); }

async function layani(context) {
    const { request, env } = context;
    const url = new URL(request.url);
    const id = url.searchParams.get('id') || '';
    if (!idSah(id)) return teks('ID lagu tidak sah', 400);
    if (!env.RADIO_KV) return teks('Binding RADIO_KV belum dipasang di setelan Cloudflare', 500);
    const izin = await lagu_terdaftar(id);
    if (!izin.ok) return teks('Lagu tidak terdaftar', 404);

    const cache = (typeof caches !== 'undefined') ? caches.default : null;
    const kunciCache = new Request(url.origin + '/api/kv?id=' + id, { method: 'GET' });
    const range = request.headers.get('Range');
    if (cache) {
        try {
            const hit = await cache.match(range ? new Request(kunciCache.url, { headers: { Range: range } }) : kunciCache);
            if (hit) {
                if (!range || hit.status === 206 || hit.status === 416) return hit;
                return jawabRange(await hit.arrayBuffer(), range, hit.headers);
            }
        } catch (e) { /* lanjut ke KV */ }
    }
    let buf;
    try { buf = await env.RADIO_KV.get('lagu:' + id, 'arrayBuffer'); } catch (e) { return teks('Gagal membaca penyimpanan', 502); }
    if (!buf) return teks('File lagu tidak ditemukan', 404);
    const mime = /^audio\/[a-z0-9.+-]+$/i.test(izin.mime) ? izin.mime : 'audio/mpeg';
    const header = new Headers({
        'Content-Type': mime, 'Content-Length': String(buf.byteLength), 'Accept-Ranges': 'bytes',
        'Cache-Control': 'public, max-age=86400', 'X-Content-Type-Options': 'nosniff'
    });
    if (cache) { try { context.waitUntil(cache.put(kunciCache, new Response(buf, { status: 200, headers: header }))); } catch (e) { /* abaikan */ } }
    return range ? jawabRange(buf, range, header) : new Response(buf, { status: 200, headers: header });
}

export async function onRequestPut(context) {
    const { request, env } = context;
    const ditolak = await periksaAdmin(request, env);
    if (ditolak) return teks(ditolak.pesan, ditolak.status);
    if (!env.RADIO_KV) return teks('Binding RADIO_KV belum dipasang di setelan Cloudflare', 500);
    const id = new URL(request.url).searchParams.get('id') || '';
    if (!idSah(id)) return teks('ID lagu tidak sah', 400);
    const mime = (request.headers.get('Content-Type') || '').toLowerCase();
    if (!/^audio\/[a-z0-9.+-]+$/.test(mime)) return teks('Jenis file harus audio', 415);
    const panjang = Number(request.headers.get('Content-Length') || 0);
    if (panjang > BATAS_BYTE) return teks('File terlalu besar (maks 24 MB)', 413);
    const buf = await request.arrayBuffer();
    if (buf.byteLength < 1024) return teks('File terlalu kecil/rusak', 400);
    if (buf.byteLength > BATAS_BYTE) return teks('File terlalu besar (maks 24 MB)', 413);
    try { await env.RADIO_KV.put('lagu:' + id, buf, { metadata: { mime: mime, size: buf.byteLength } }); }
    catch (e) { return teks('Penyimpanan Cloudflare menolak: ' + (e && e.message ? e.message : 'batas harian/ukuran tercapai'), 507); }
    return new Response(JSON.stringify({ ok: true, size: buf.byteLength }), { status: 200, headers: { 'Content-Type': 'application/json' } });
}

export async function onRequestDelete(context) {
    const { request, env } = context;
    const ditolak = await periksaAdmin(request, env);
    if (ditolak) return teks(ditolak.pesan, ditolak.status);
    if (!env.RADIO_KV) return teks('Binding RADIO_KV belum dipasang di setelan Cloudflare', 500);
    const id = new URL(request.url).searchParams.get('id') || '';
    if (!idSah(id)) return teks('ID lagu tidak sah', 400);
    try { await env.RADIO_KV.delete('lagu:' + id); } catch (e) { return teks('Gagal menghapus: ' + (e && e.message ? e.message : ''), 502); }
    izinCache.delete(id);
    return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'Content-Type': 'application/json' } });
}

// Browser pendengar tidak perlu menyimpan lagu (cache di server Cloudflare tetap dipakai)
export async function onRequestGet(context) {
    const r = await layani(context);
    const h = new Headers(r.headers);
    h.set('Cache-Control', 'no-store');
    return new Response(r.body, { status: r.status, headers: h });
}
