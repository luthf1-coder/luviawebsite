// Kunci web Firebase (memang bersifat publik, sama seperti di videos-data.js)
const FIREBASE_WEB_KEY = 'AIzaSyDQfY4Q3ulm0NOZyzSdbzYb53SNCFCZrj0';

// Memastikan pengirim adalah admin. ID token diperiksa langsung ke Firebase.
async function periksaAdmin(request, env) {
    if (!env.ADMIN_UID) return { status: 500, pesan: 'ADMIN_UID belum dipasang di setelan Cloudflare' };
    const m = (request.headers.get('Authorization') || '').match(/^Bearer (.+)$/);
    if (!m) return { status: 401, pesan: 'Login admin diperlukan' };
    let r;
    try {
        r = await fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + FIREBASE_WEB_KEY, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ idToken: m[1] })
        });
    } catch (e) {
        return { status: 502, pesan: 'Gagal menghubungi layanan login' };
    }
    if (!r.ok) return { status: 401, pesan: 'Sesi tidak sah. Silakan login lagi' };
    const data = await r.json().catch(() => null);
    const akun = data && data.users && data.users[0];
    if (!akun || akun.localId !== env.ADMIN_UID || akun.disabled) return { status: 403, pesan: 'Akun ini bukan admin' };
    return null;
}

export async function onRequestPut(context) {
    const { request, env } = context;

    const ditolak = await periksaAdmin(request, env);
    if (ditolak) return new Response(ditolak.pesan, { status: ditolak.status });

    // Ambil nama file dari header (dikirim oleh frontend admin.html)
    const fileName = request.headers.get('X-File-Name');
    if (!fileName) return new Response("Nama file tidak ditemukan", { status: 400 });

    // Ambil API Key dari Brankas Cloudflare (Environment Variables)
    const accessKey = env.IA_ACCESS_KEY;
    const secretKey = env.IA_SECRET_KEY;

    if (!accessKey || !secretKey) {
        return new Response("Kunci API belum dipasang di setelan Cloudflare", { status: 500 });
    }

    // Bikin nama item unik untuk Internet Archive
    const uniqueBucket = "luvia-post-" + Date.now();
    let namaAsli = fileName;
    try { namaAsli = decodeURIComponent(fileName); } catch (e) {}
    const safeName = namaAsli.replace(/[^a-zA-Z0-9.]/g, '_');
    const url = `https://s3.us.archive.org/${uniqueBucket}/${safeName}`;

    // Teruskan file dari Browser -> Cloudflare -> Internet Archive
    const iaRequest = new Request(url, {
        method: 'PUT',
        body: request.body, // Alirkan file langsung
        headers: {
            'Authorization': `LOW ${accessKey}:${secretKey}`,
            'x-archive-auto-make-bucket': '1',
            'x-archive-meta-title': 'Luvia Post Media',
            'Content-Type': request.headers.get('Content-Type') || 'application/octet-stream'
        },
        duplex: 'half' // Wajib untuk serverless streaming
    });

    try {
        const iaResponse = await fetch(iaRequest);
        if (iaResponse.ok) {
            // Jika sukses, kembalikan Link Asli Internet Archive ke Browser
            const finalUrl = `https://archive.org/download/${uniqueBucket}/${safeName}`;
            return new Response(JSON.stringify({ success: true, url: finalUrl }), { status: 200 });
        } else {
            return new Response("Ditolak oleh Internet Archive: " + iaResponse.status, { status: iaResponse.status });
        }
    } catch (err) {
        return new Response("Error Jaringan Cloudflare: " + err.message, { status: 500 });
    }
}
