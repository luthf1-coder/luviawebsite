// MODE PERBAIKAN - berjalan di server Cloudflare sebelum halaman dikirim
const DB = 'https://luvia-studio-tv-default-rtdb.firebaseio.com/settings/maintenance.json';

export async function onRequest(context) {
    const path = new URL(context.request.url).pathname;
    const nama = path.split('/').pop();
    const fileLain = /\.[a-z0-9]+$/i.test(nama) && !/\.html$/i.test(nama);

    // Admin, API, dan file (gambar, css, js) selalu boleh lewat
    if (path.startsWith('/api/') || /^\/admin(\.html)?\/?$/i.test(path) || fileLain) return context.next();

    let data = null;
    try {
        const r = await fetch(DB, { signal: AbortSignal.timeout(3000) });
        if (r.ok) data = await r.json();
    } catch (e) {} // database gagal dibaca -> website tetap dibuka

    if (!data || data.aktif !== true) return context.next();

    return new Response(halaman(String(data.alasan || '').trim()), {
        status: 503,
        headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'retry-after': '3600' }
    });
}

function aman(s) {
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function halaman(alasan) {
    const kotak = alasan ? '<div class="alasan">' + aman(alasan) + '</div>' : '';
    return `<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Sedang Perbaikan - LUVIA STUDIO TV</title>
<style>
body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0a0910;color:#fff;font-family:Arial,sans-serif;text-align:center;padding:24px;box-sizing:border-box}
main{max-width:480px}
.ikon{font-size:64px}
h1{font-size:24px;margin:16px 0 8px}
p{color:#bbb;line-height:1.6}
.alasan{margin-top:20px;padding:16px;border-radius:10px;background:#1c1930;line-height:1.6;white-space:pre-wrap;overflow-wrap:anywhere}
</style>
</head>
<body>
<main>
<div class="ikon">🛠️</div>
<h1>Website Sedang Perbaikan</h1>
<p>Mohon maaf, LUVIA STUDIO TV akan segera kembali.</p>
${kotak}
</main>
<script>
// cek tiap 30 detik: kalau perbaikan selesai, halaman dimuat ulang
setInterval(function () {
    fetch('${DB}', { cache: 'no-store' }).then(function (r) { return r.json(); })
        .then(function (d) { if (!d || d.aktif !== true) location.reload(); }).catch(function () {});
}, 30000);
</script>
</body>
</html>`;
}
