// Isi otomatis judul & artis lagu: Gemini (merapikan nama file/judul) + Last.fm (mencocokkan nama resmi).
// Rahasia di Cloudflare (opsional): GEMINI_API_KEY. Pencocokan judul/artis: MusicBrainz (gratis, tanpa kunci).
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

// Bantuan: ambil nama artis dari hasil MusicBrainz (bisa lebih dari satu artis, misal "A & B")
function namaArtisMB(t) {
    const kredit = Array.isArray(t['artist-credit']) ? t['artist-credit'] : [];
    return kredit.map(k => ((k && (k.name || (k.artist && k.artist.name))) || '') + ((k && k.joinphrase) || '')).join('').trim();
}

// Cari judul & artis resmi di MusicBrainz (gratis, tanpa API key)
async function cocokkanMusicBrainz(judul, artis) {
    if (!judul) return null;
    let query = 'recording:"' + judul.replace(/"/g, '') + '"';
    if (artis) query += ' AND artist:"' + artis.replace(/"/g, '') + '"';
    const url = 'https://musicbrainz.org/ws/2/recording/?fmt=json&limit=5&query=' + encodeURIComponent(query);
    let r;
    try {
        r = await fetch(url, {
            headers: {
                'User-Agent': 'LuviaStudioTV/1.0 ( ganti-dengan-email-kamu@contoh.com )',
                'Accept': 'application/json'
            }
        });
    } catch (e) { return null; }
    if (!r.ok) return null;
    const d = await r.json().catch(() => null);
    const daftar = (d && Array.isArray(d.recordings)) ? d.recordings : [];
    const cocok = daftar.find(t => t && Number(t.score) >= 90 && mirip(t.title, judul) && (!artis || mirip(namaArtisMB(t), artis)));
    return cocok ? { title: String(cocok.title).slice(0, 120), artist: namaArtisMB(cocok).slice(0, 120) } : null;
}

export async function onRequestPost(context) {
    const { request, env } = context;
    const ditolak = await periksaAdmin(request, env);
    if (ditolak) return json({ error: ditolak.pesan }, ditolak.status);

    const isi = await request.json().catch(() => null);
    const mentah = String((isi && isi.teks) || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 300);
    if (!mentah) return json({ error: 'Teks kosong' }, 400);

    const sumber = [];
    let hasil = await tanyaGemini(env, mentah);
    if (hasil) sumber.push('Gemini'); else hasil = rapikanBiasa(mentah);
    if (!hasil.title) hasil = { title: mentah, artist: '' };
    const mb = await cocokkanMusicBrainz(hasil.title, hasil.artist);
    if (mb) { hasil = { title: mb.title, artist: mb.artist || hasil.artist }; sumber.push('MusicBrainz'); }
    return json({ title: hasil.title, artist: hasil.artist, sumber: sumber.length ? sumber.join(' + ') : 'pembersihan sederhana' });
}
