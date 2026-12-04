// Isi otomatis judul & artis lagu: Gemini (merapikan nama file/judul) + Last.fm (mencocokkan nama resmi).
// Hanya admin yang boleh memakai. Rahasia di Cloudflare: GEMINI_API_KEY, LASTFM_API_KEY (boleh salah satu).
// Opsional: GEMINI_MODEL (nama model, kalau mau mengganti bawaan).

const FIREBASE_WEB_KEY = 'AIzaSyDQfY4Q3ulm0NOZyzSdbzYb53SNCFCZrj0';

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

function json(o, status) {
    return new Response(JSON.stringify(o), { status: status || 200, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
}

// Pembersihan sederhana tanpa AI (cadangan bila Gemini tidak tersedia)
function rapikanBiasa(mentah) {
    let t = String(mentah || '').replace(/\.(mp3|m4a|aac|ogg|opus|wav|flac)$/i, '').replace(/[_]+/g, ' ');
    t = t.replace(/[\(\[\{][^\)\]\}]*(official|video|audio|lyric|lirik|mv|hd|hq|kbps|remaster|live|download|mp3)[^\)\]\}]*[\)\]\}]/gi, ' ');
    t = t.replace(/\b\d{2,3}\s?kbps\b/gi, ' ').replace(/^\s*\d{1,3}[\.\)\-\s]+(?=\D)/, '').replace(/\s+/g, ' ').trim();
    let judul = t, artis = '';
    const p = t.split(/\s[-–—]\s/);
    if (p.length >= 2) { artis = p[0].trim(); judul = p.slice(1).join(' - ').trim(); }
    return { title: judul, artist: artis };
}

async function tanyaGemini(env, mentah) {
    if (!env.GEMINI_API_KEY) return null;
    const calon = [env.GEMINI_MODEL, 'gemini-flash-latest', 'gemini-2.5-flash', 'gemini-2.0-flash'].filter(Boolean);
    const perintah = 'Kamu merapikan metadata lagu. Dari teks berikut (nama file atau judul lagu) tentukan JUDUL lagu dan nama ARTIS yang benar. ' +
        'Buang noise: "(Official Video)", "Lirik", bitrate/kbps, nomor urut, garis bawah, nama situs unduhan. Perbaiki huruf besar/kecil dan ejaan yang jelas keliru. ' +
        'JANGAN mengarang: bila artis tidak bisa dipastikan, kosongkan "artist". Jawab HANYA JSON {"title":"...","artist":"..."}.\n\nTeks: ' + mentah;
    for (const model of calon) {
        let r;
        try {
            r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
                body: JSON.stringify({
                    contents: [{ parts: [{ text: perintah }] }],
                    generationConfig: { temperature: 0, responseMimeType: 'application/json' }
                })
            });
        } catch (e) { return null; }
        if (r.status === 404) continue;                 // nama model tidak ada: coba berikutnya
        if (!r.ok) return null;
        const d = await r.json().catch(() => null);
        const teks = d && d.candidates && d.candidates[0] && d.candidates[0].content && d.candidates[0].content.parts && d.candidates[0].content.parts[0] && d.candidates[0].content.parts[0].text;
        try {
            const o = JSON.parse(String(teks || '').replace(/^```json|```$/g, '').trim());
            if (o && typeof o.title === 'string' && o.title.trim()) return { title: o.title.trim().slice(0, 120), artist: String(o.artist || '').trim().slice(0, 120) };
        } catch (e) { /* jawaban tidak berbentuk JSON */ }
        return null;
    }
    return null;
}

function mirip(a, b) {
    const n = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    a = n(a); b = n(b);
    return !!a && !!b && (a === b || a.includes(b) || b.includes(a));
}

async function cocokkanLastfm(env, judul, artis) {
    if (!env.LASTFM_API_KEY || !judul) return null;
    const q = new URLSearchParams({ method: 'track.search', track: judul, api_key: env.LASTFM_API_KEY, format: 'json', limit: '5' });
    if (artis) q.set('artist', artis);
    let r;
    try { r = await fetch('https://ws.audioscrobbler.com/2.0/?' + q.toString()); } catch (e) { return null; }
    if (!r.ok) return null;
    const d = await r.json().catch(() => null);
    let daftar = d && d.results && d.results.trackmatches && d.results.trackmatches.track;
    if (!Array.isArray(daftar)) daftar = daftar ? [daftar] : [];
    const cocok = daftar.find(t => t && mirip(t.name, judul) && (!artis || mirip(t.artist, artis))) || (!artis ? daftar.find(t => t && mirip(t.name, judul)) : null);
    return cocok ? { title: String(cocok.name).slice(0, 120), artist: String(cocok.artist || '').slice(0, 120) } : null;
}

export async function onRequestPost(context) {
    const { request, env } = context;
    const ditolak = await periksaAdmin(request, env);
    if (ditolak) return json({ error: ditolak.pesan }, ditolak.status);
    if (!env.GEMINI_API_KEY && !env.LASTFM_API_KEY) return json({ error: 'GEMINI_API_KEY / LASTFM_API_KEY belum dipasang di setelan Cloudflare' }, 500);

    const isi = await request.json().catch(() => null);
    const mentah = String((isi && isi.teks) || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 300);
    if (!mentah) return json({ error: 'Teks kosong' }, 400);

    const sumber = [];
    let hasil = await tanyaGemini(env, mentah);
    if (hasil) sumber.push('Gemini'); else hasil = rapikanBiasa(mentah);
    if (!hasil.title) hasil = { title: mentah, artist: '' };
    const lf = await cocokkanLastfm(env, hasil.title, hasil.artist);
    if (lf) { hasil = { title: lf.title, artist: lf.artist || hasil.artist }; sumber.push('Last.fm'); }
    return json({ title: hasil.title, artist: hasil.artist, sumber: sumber.length ? sumber.join(' + ') : 'pembersihan sederhana' });
}
