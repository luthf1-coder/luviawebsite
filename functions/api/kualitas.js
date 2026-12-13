// Pilihan kualitas suara radio (Sedang 64 kbps / Hemat data 32 kbps) untuk pendengar berkoneksi lemah.
//
//   GET /api/kualitas?k=lagu|jeda&id=ID&q=sedang|hemat            -> putar versi hemat (jika sudah siap)
//   GET /api/kualitas?k=lagu|jeda&id=ID&q=sedang|hemat&hangat=1   -> minta versi hemat DIBUAT (tanpa kirim file)
//
// Cara kerja:
//   - Versi hemat dibuat oleh GitHub Actions (ffmpeg, gratis) lalu disimpan sementara di Cloudflare KV
//     (hilang otomatis setelah 40 menit). Dibuat HANYA kalau ada pendengar yang memilih kualitas hemat.
//   - Kalau versi hemat belum siap, pendengar dialihkan ke jalur Tahap 1 (kualitas asli) supaya tidak pernah macet.
//   - Browser pendengar tidak menyimpan apa pun (no-store).
// Butuh: binding RADIO_KV (sudah ada) + variabel rahasia GH_DISPATCH_TOKEN di Cloudflare Pages.

const DB = 'https://luvia-studio-tv-default-rtdb.firebaseio.com';
const GH_REPO = 'luthf1-coder/luviawebsite';
const GH_ALUR = 'kualitas.yml';
const GH_CABANG = 'main';
const UMUR_DETIK = 40 * 60;
const KUALITAS = { sedang: true, hemat: true };
const dataCache = new Map();
const sudahKirim = new Map();

function teks(pesan, status) {
    return new Response(pesan, { status: status, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
}
function pindah(alamat) {
    return new Response(null, { status: 302, headers: { Location: alamat, 'Cache-Control': 'no-store' } });
}

// Hanya lagu/jeda yang terdaftar di database yang boleh diproses
async function ambilData(jenis, id, asal) {
    const kc = jenis + ':' + id, kini = Date.now();
    const c = dataCache.get(kc);
    if (c && c.sampai > kini) return c.data;
    let data = null;
    try {
        if (jenis === 'jeda') {
            const r = await fetch(DB + '/radio_jeda/daftar/' + encodeURIComponent(id) + '.json');
            const d = r.ok ? await r.json() : null;
            if (d && !d.closing && /^https:\/\/[^\s"'<>]+$/i.test(d.url || '')) {
                data = { sumber: d.url, asli: '/api/siap?k=jeda&id=' + encodeURIComponent(id) };
            }
        } else {
            const r = await fetch(DB + '/radio_tracks/' + encodeURIComponent(id) + '.json');
            const d = r.ok ? await r.json() : null;
            if (d && d.src === 'link' && /^https:\/\/[^\s"'<>]+$/i.test(d.url || '')) {
                data = { sumber: d.url, asli: '/api/siap?k=lagu&id=' + encodeURIComponent(id) };
            } else if (d && d.src === 'drive') {
                data = { sumber: asal + '/api/audio?id=' + encodeURIComponent(id), asli: '/api/audio?id=' + encodeURIComponent(id) };
            } else if (d && d.src === 'kv') {
                data = { sumber: asal + '/api/kv?id=' + encodeURIComponent(id), asli: '/api/kv?id=' + encodeURIComponent(id) };
            }
        }
    } catch (e) { /* dianggap tidak terdaftar */ }
    if (dataCache.size > 300) dataCache.clear();
    dataCache.set(kc, { data: data, sampai: kini + 60 * 1000 });
    return data;
}

async function kunciKV(jenis, id, q, sumber) {
    const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(sumber));
    const hex = Array.from(new Uint8Array(h)).slice(0, 6).map(b => b.toString(16).padStart(2, '0')).join('');
    return 'kual:' + jenis + ':' + id + ':' + q + ':' + hex;
}

// Meminta GitHub Actions membuat versi hemat
async function kirimKerja(env, kunci, sumber, q) {
    if (!env.GH_DISPATCH_TOKEN) return;
    const t = sudahKirim.get(kunci);
    if (t && t > Date.now()) return;
    sudahKirim.set(kunci, Date.now() + 20 * 60 * 1000);
    if (sudahKirim.size > 300) sudahKirim.clear();
    try {
        const r = await fetch('https://api.github.com/repos/' + GH_REPO + '/actions/workflows/' + GH_ALUR + '/dispatches', {
            method: 'POST',
            headers: {
                Authorization: 'Bearer ' + env.GH_DISPATCH_TOKEN,
                Accept: 'application/vnd.github+json',
                'X-GitHub-Api-Version': '2022-11-28',
                'User-Agent': 'luvia-radio',
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ ref: GH_CABANG, inputs: { kunci: kunci, sumber: sumber, q: q } })
        });
        if (!r.ok) sudahKirim.set(kunci, Date.now() + 2 * 60 * 1000);   // gagal: coba lagi sebentar lagi
    } catch (e) { sudahKirim.delete(kunci); }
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
    const q = url.searchParams.get('q') || '';
    const hangat = url.searchParams.get('hangat') === '1';
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) return teks('ID tidak sah', 400);
    if (!KUALITAS[q]) return teks('Kualitas tidak dikenal', 400);

    const data = await ambilData(jenis, id, url.origin);
    if (!data) return teks('Lagu tidak terdaftar', 404);
    const asli = new URL(data.asli, url.origin).href;
    if (!env.RADIO_KV) return hangat ? new Response(null, { status: 204 }) : pindah(asli);

    const kunci = await kunciKV(jenis, id, q, data.sumber);

    if (hangat) {
        let ada = false;
        try {
            const cek = await env.RADIO_KV.getWithMetadata(kunci, { type: 'stream', cacheTtl: 30 });
            if (cek && cek.value) { ada = true; try { cek.value.cancel(); } catch (e) {} }
        } catch (e) { /* anggap belum ada */ }
        if (!ada) context.waitUntil(kirimKerja(env, kunci, data.sumber, q));
        return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
                if (url.searchParams.get('cek') === '1') return teks(JSON.stringify({ siap: ada }), 200);
    }

    const cache = (typeof caches !== 'undefined') ? caches.default : null;
    const kunciCache = new Request(url.origin + '/api/kualitas?s=' + encodeURIComponent(kunci), { method: 'GET' });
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
    try { hasil = await env.RADIO_KV.getWithMetadata(kunci, { type: 'arrayBuffer', cacheTtl: 30 }); } catch (e) { hasil = null; }
    if (!hasil || !hasil.value) {
        context.waitUntil(kirimKerja(env, kunci, data.sumber, q));   // belum siap: minta dibuat untuk berikutnya
        return pindah(asli);                                          // sementara pakai kualitas asli
    }
    const buf = hasil.value;
    const header = new Headers({
        'Content-Type': 'audio/mpeg', 'Content-Length': String(buf.byteLength), 'Accept-Ranges': 'bytes',
        'Cache-Control': 'public, max-age=' + UMUR_DETIK, 'X-Content-Type-Options': 'nosniff'
    });
    if (cache) { try { context.waitUntil(cache.put(kunciCache, new Response(buf, { status: 200, headers: header }))); } catch (e) { /* abaikan */ } }
    return range ? jawabRange(buf, range, header) : new Response(buf, { status: 200, headers: header });
}

export async function onRequestGet(context) {
    const r = await layani(context);
    if (r.status === 302 || r.status === 204) return r;
    const h = new Headers(r.headers);
    h.set('Cache-Control', 'no-store');
    return new Response(r.body, { status: r.status, headers: h });
}
