// "Penyiap lagu berikutnya" untuk radio (khusus lagu / audio jeda dari LINK LANGSUNG).
// Cara kerja:
//   1) Beberapa menit sebelum lagu berganti, radio.html memanggil  /api/siap?k=lagu&id=ID&hangat=1
//      -> file lagu diunduh SATU kali dari link aslinya, lalu disimpan sementara di Cloudflare KV.
//   2) Saat gilirannya tiba, pendengar memutar lagu dari Cloudflare (cepat, tidak lag).
//   3) Salinan sementara DIHAPUS OTOMATIS oleh Cloudflare setelah 40 menit (tidak menumpuk).
//   4) Browser pendengar TIDAK menyimpan apa pun (Cache-Control: no-store).
// Kalau salinan belum siap / gagal, pendengar otomatis dialihkan ke link asli (tidak ada yang rusak).
// Memakai binding KV bernama RADIO_KV (yang sama dengan kv.js). Tidak perlu variabel baru.

const DB = 'https://luvia-studio-tv-default-rtdb.firebaseio.com';
const BATAS_BYTE = 24 * 1024 * 1024;     // batas KV gratis 25 MiB per file
const UMUR_DETIK = 40 * 60;              // salinan hilang sendiri setelah 40 menit
const sedangDisiapkan = new Set();
const gagalSampai = new Map();
const dataCache = new Map();

function teks(pesan, status) {
    return new Response(pesan, { status: status, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
}
function pindah(alamat) {
    return new Response(null, { status: 302, headers: { Location: alamat, 'Cache-Control': 'no-store' } });
}

// Hanya lagu/jeda yang terdaftar di database yang boleh lewat (situsmu bukan "perantara" bebas)
async function ambilData(jenis, id) {
    const kc = jenis + ':' + id, kini = Date.now();
    const c = dataCache.get(kc);
    if (c && c.sampai > kini) return c.data;
    let data = null;
    try {
        const jalur = jenis === 'jeda' ? '/radio_jeda/daftar/' : '/radio_tracks/';
        const r = await fetch(DB + jalur + encodeURIComponent(id) + '.json');
        if (r.ok) {
            const d = await r.json();
            if (d && !d.closing && /^https:\/\/[^\s"'<>]+$/i.test(d.url || '') && (jenis === 'jeda' || d.src === 'link')) {
                data = { url: d.url, mime: String(d.mime || '') };
            }
        }
    } catch (e) { /* dianggap tidak terdaftar */ }
    if (dataCache.size > 300) dataCache.clear();
    dataCache.set(kc, { data: data, sampai: kini + 60 * 1000 });
    return data;
}

// Kunci KV memuat sidik jari link: kalau admin mengganti link, salinan lama otomatis tidak dipakai
async function kunciKV(jenis, id, url) {
    const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(url));
    const hex = Array.from(new Uint8Array(h)).slice(0, 6).map(b => b.toString(16).padStart(2, '0')).join('');
    return 'siap:' + jenis + ':' + id + ':' + hex;
}

async function siapkan(env, kunci, data) {
    if (sedangDisiapkan.has(kunci)) return false;
    const gagal = gagalSampai.get(kunci);
    if (gagal && gagal > Date.now()) return false;
    sedangDisiapkan.add(kunci);
    try {
        const r = await fetch(data.url, { redirect: 'follow', headers: { 'User-Agent': 'Mozilla/5.0 (compatible; LuviaRadio/1.0)', Accept: 'audio/*,*/*;q=0.5' } });
        if (!r.ok) throw new Error('status ' + r.status);
        const jenis = (r.headers.get('Content-Type') || '').toLowerCase().split(';')[0].trim();
        if (/mpegurl|html|json|^text\//.test(jenis)) throw new Error('bukan file audio biasa');
        if (Number(r.headers.get('Content-Length') || 0) > BATAS_BYTE) throw new Error('terlalu besar');
        const buf = await r.arrayBuffer();
        if (buf.byteLength < 1024 || buf.byteLength > BATAS_BYTE) throw new Error('ukuran tidak sesuai');
        const mime = /^(audio|video)\/[a-z0-9.+-]+$/.test(jenis) ? jenis : 'audio/mpeg';
        await env.RADIO_KV.put(kunci, buf, { expirationTtl: UMUR_DETIK, metadata: { mime: mime, size: buf.byteLength } });
        return true;
    } catch (e) {
        gagalSampai.set(kunci, Date.now() + 10 * 60 * 1000);   // jangan dicoba terus-terusan
        return false;
    } finally {
        sedangDisiapkan.delete(kunci);
    }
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

async function layani(context) {
    const { request, env } = context;
    const url = new URL(request.url);
    const jenis = url.searchParams.get('k') === 'jeda' ? 'jeda' : 'lagu';
    const id = url.searchParams.get('id') || '';
    const hangat = url.searchParams.get('hangat') === '1';
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) return teks('ID tidak sah', 400);

    const data = await ambilData(jenis, id);
    if (!data) return teks('Lagu tidak terdaftar', 404);
    if (!env.RADIO_KV) return hangat ? new Response(null, { status: 204 }) : pindah(data.url);

    const kunci = await kunciKV(jenis, id, data.url);

    // Permintaan "siapkan": cukup memastikan salinan ada, tanpa mengirim file ke pendengar
    if (hangat) {
        let ada = false;
        try {
            const cek = await env.RADIO_KV.getWithMetadata(kunci, 'stream');
            if (cek && cek.value) { ada = true; try { cek.value.cancel(); } catch (e) {} }
        } catch (e) { /* anggap belum ada */ }
        if (!ada) context.waitUntil(siapkan(env, kunci, data));
        return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
    }

    const cache = (typeof caches !== 'undefined') ? caches.default : null;
    const kunciCache = new Request(url.origin + '/api/siap?s=' + encodeURIComponent(kunci), { method: 'GET' });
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

    let hasil = null;
    try { hasil = await env.RADIO_KV.getWithMetadata(kunci, 'arrayBuffer'); } catch (e) { hasil = null; }
    if (!hasil || !hasil.value) {
        // Belum siap: sambil menyiapkan untuk berikutnya, pendengar ini diarahkan ke link asli
        context.waitUntil(siapkan(env, kunci, data));
        return pindah(data.url);
    }
    const buf = hasil.value;
    const mime = (hasil.metadata && /^(audio|video)\/[a-z0-9.+-]+$/.test(hasil.metadata.mime || '')) ? hasil.metadata.mime : 'audio/mpeg';
    const header = new Headers({
        'Content-Type': mime, 'Content-Length': String(buf.byteLength), 'Accept-Ranges': 'bytes',
        'Cache-Control': 'public, max-age=' + UMUR_DETIK, 'X-Content-Type-Options': 'nosniff'
    });
    if (cache) { try { context.waitUntil(cache.put(kunciCache, new Response(buf, { status: 200, headers: header }))); } catch (e) { /* abaikan */ } }
    return range ? jawabRange(buf, range, header) : new Response(buf, { status: 200, headers: header });
}

// Browser pendengar tidak menyimpan apa pun (no-store)
export async function onRequestGet(context) {
    const r = await layani(context);
    if (r.status === 302 || r.status === 204) return r;
    const h = new Headers(r.headers);
    h.set('Cache-Control', 'no-store');
    return new Response(r.body, { status: r.status, headers: h });
}
