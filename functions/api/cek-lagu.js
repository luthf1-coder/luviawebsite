// Cek lagu di server Cloudflare, HP admin hanya menerima hasilnya
const KEY = 'AIzaSyDQfY4Q3ulm0NOZyzSdbzYb53SNCFCZrj0';
const json = (d, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

async function admin(request, env) {
    const token = (request.headers.get('Authorization') || '').replace(/^Bearer /, '');
    if (!token || !env.ADMIN_UID) return false;
    const r = await fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + KEY, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken: token })
    });
    if (!r.ok) return false;
    const d = await r.json();
    return !!(d.users && d.users[0] && d.users[0].localId === env.ADMIN_UID);
}

async function cek(alamat, env, kv) {
    let url = alamat;
    const u = new URL(alamat, 'https://x.invalid');
    const id = u.searchParams.get('id') || '';
    if (alamat.startsWith('/api/kv?')) return kv.has('lagu:' + id) ? '' : 'File tidak ada di penyimpanan Cloudflare.';
    if (alamat.startsWith('/api/audio?')) {
        url = 'https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(id) + '?alt=media&key=' + encodeURIComponent(env.DRIVE_API_KEY);
    } else if (!alamat.startsWith('https://')) return 'Alamat audio tidak sah.';
    try {
        const r = await fetch(url, { headers: { Range: 'bytes=0-0' }, signal: AbortSignal.timeout(10000) });
        const jenis = r.headers.get('Content-Type') || '';
        if (r.body) await r.body.cancel();
        if (!r.ok) return 'Sumber lagu menjawab kode ' + r.status + '.';
        return /^(audio|video)\/|octet-stream|ogg/i.test(jenis) ? '' : 'Isinya bukan file audio.';
    } catch (e) { return 'Sumber lagu tidak bisa dihubungi.'; }
}

export async function onRequestPost({ request, env }) {
    if (!(await admin(request, env))) return json({ error: 'Bukan admin' }, 401);
    const body = await request.json().catch(() => null);
    const daftar = body && Array.isArray(body.daftar) ? body.daftar.slice(0, 20).map(String) : [];
    const kv = new Set();
    if (env.RADIO_KV && daftar.some(a => a.startsWith('/api/kv?'))) {
        let cursor;
        do {
            const l = await env.RADIO_KV.list({ prefix: 'lagu:', cursor });
            l.keys.forEach(k => kv.add(k.name));
            cursor = l.list_complete ? null : l.cursor;
        } while (cursor);
    }
    return json({ hasil: await Promise.all(daftar.map(a => cek(a, env, kv))) });
}
