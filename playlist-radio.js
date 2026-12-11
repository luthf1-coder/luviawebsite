// ============================================================
// TAMBAHAN HALAMAN ADMIN (tab Station). Dimuat paling bawah di admin.html
//  1. Playlist + centang "disiarkan"
//  2. Lagu/audio rusak ditandai di database -> otomatis dilompati
//  3. Hitung mundur + periksa semua lagu sebelum siaran dinyalakan
//  4. Foto thumbnail diupload ke Google Drive (folder LUVIA THUMBNAIL)
//  5. Link Google Drive bisa dipakai di "Tambah dari link"
// ============================================================
(function () {
    'use strict';

    // ---------- PENGATURAN (boleh diubah) ----------
    const HITUNG_MUNDUR = 20;                    // detik sebelum siaran dimulai
    const PARALEL = 3;                           // berapa lagu dicek bersamaan
    const CEK_ULANG_AKTIF = 5 * 60 * 1000;       // saat siaran: lagu berikutnya dicek ulang tiap 5 menit
    const CEK_ULANG_RUSAK = 3 * 60 * 1000;       // lagu rusak dicoba lagi tiap 3 menit (pulih otomatis)

    let playlist = {}, semuaSiar = true, siar = false, offset = 0, terpantau = false;
    const buka = new Set();                      // bagian playlist yang sedang dibuka
    const cariPl = {};
    const sekarang = () => Date.now() + offset;
    const el = (tag, css, teks) => { const e = document.createElement(tag); if (css) e.style.cssText = css; if (teks != null) e.textContent = teks; return e; };
    const gagalSimpan = e => drvPesan('Gagal menyimpan: ' + e.message, '#ff6b6b');
    const cfgDb = sub => firebase.database().ref('radio_config/' + sub);

    function alamat(t) {
        if (t.src === 'drive') return '/api/audio?id=' + encodeURIComponent(t.id);
        if (t.src === 'kv') return '/api/kv?id=' + encodeURIComponent(t.id);
        return t.url || '';
    }
    const daftarPl = () => Object.keys(playlist).map(id => Object.assign({ id: id }, playlist[id]))
        .sort((a, b) => (a.urutan || 0) - (b.urutan || 0) || a.id.localeCompare(b.id));
    const isiPl = p => Object.keys(p.lagu || {}).sort((a, b) => p.lagu[a] - p.lagu[b] || a.localeCompare(b));
    const cfgPilih = () => ({ semuaSiar: semuaSiar, playlist: playlist });

    // ================= TANDAI RUSAK =================
    async function internetAda() {
        if (navigator.onLine === false) return false;
        try { return (await fetch('radio.html', { method: 'HEAD', cache: 'no-store' })).ok; } catch (e) { return false; }
    }
    // item = { id, jenis: 'lagu' | 'jeda' }
    async function tandai(item, rusak) {
        const sumber = item.jenis === 'jeda' ? ((jedaData || {}).daftar || {}) : (drvLagu || {});
        const data = sumber[item.id];
        if (!data || (data.rusak === true) === rusak) return;        // sudah sesuai / sudah dihapus
        if (rusak && !(await internetAda())) return;                 // jangan salahkan lagu bila internet admin putus
        const path = item.jenis === 'jeda' ? 'radio_jeda/daftar/' + item.id : 'radio_tracks/' + item.id;
        await firebase.database().ref(path + '/rusak').set(rusak ? true : null).catch(gagalSimpan);
    }
    window.luviaTandaiRusak = tandai;            // dipakai juga oleh admin-station-status.js

    async function bisaDiputar(url) {
        for (let coba = 0; coba < 2; coba++) {
            try { await ukurDurasi(url); return true; }
            catch (e) { if (!coba) await new Promise(r => setTimeout(r, 1500)); }
        }
        return false;
    }

    // ================= CEK SEBELUM SIARAN =================
    function yangAkanDisiarkan() {
        const lagu = RadioJadwal.pilih(drvDaftar().filter(t => t.pakai === true && t.dur > 0), cfgPilih())
            .map(t => ({ id: t.id, jenis: 'lagu', nama: t.title || 'Tanpa judul', url: alamat(t) }));
        const jd = jedaData || {};
        const jeda = Object.keys(jd.daftar || {}).map(id => Object.assign({ id: id }, jd.daftar[id]))
            .filter(j => (j.closing || (jd.aktif === true && j.pakai === true)) && j.url)
            .map(j => ({ id: j.id, jenis: 'jeda', nama: j.nama || 'audio jeda', url: j.url }));
        return { lagu: lagu, semua: lagu.concat(jeda) };
    }

    async function periksaSemua(daftar, lapor) {
        const hasil = [];
        let i = 0, beres = 0;
        async function pekerja() {
            while (i < daftar.length) {
                const it = daftar[i++];
                hasil.push({ item: it, ok: await bisaDiputar(it.url) });
                lapor(++beres, daftar.length);
            }
        }
        await Promise.all(Array.from({ length: PARALEL }, pekerja));
        return hasil;
    }

    const simpanAsli = window.simpanRadio;
    let sibukSiap = false;
    window.simpanRadio = async function () {
        // Hanya saat berubah dari Nonaktif -> Aktif
        if (sibukSiap) return;
        if (radEl('rad-aktif').value !== '1' || radData.aktif === true) return simpanAsli();
        if (!drvLagu) return radPesan('Daftar lagu belum selesai dimuat. Tunggu sebentar.', '#ff6b6b');
        const target = yangAkanDisiarkan();
        if (!target.lagu.length) return radPesan('Tidak ada lagu yang akan disiarkan. Centang "Semua Lagu" atau sebuah playlist, dan centang "Diputar" pada lagunya.', '#ff6b6b');

        sibukSiap = true;
        const tombol = radEl('rad-simpan'); tombol.disabled = true;
        let sisa = HITUNG_MUNDUR, beres = 0, tayang = null;
        const tulis = () => radPesan('⏳ Persiapan siaran: ' + beres + '/' + target.semua.length + ' audio diperiksa • ' +
            (sisa > 0 ? 'mulai dalam ' + sisa + ' detik' : 'menunggu pemeriksaan selesai') + '. Jangan tutup halaman ini.', '#ffd24d');
        try {
            await cfgDb('persiapan').set(sekarang() + HITUNG_MUNDUR * 1000);
            tulis();
            tayang = setInterval(() => { sisa = Math.max(0, sisa - 1); tulis(); }, 1000);
            const [hasil] = await Promise.all([
                periksaSemua(target.semua, n => { beres = n; tulis(); }),
                new Promise(r => setTimeout(r, HITUNG_MUNDUR * 1000))
            ]);
            clearInterval(tayang);
            const lolos = hasil.filter(h => h.ok && h.item.jenis === 'lagu').length;
            if (!lolos) throw new Error('Tidak ada satu pun lagu yang bisa dimuat. Cek koneksi internet / sambungan Drive, lalu coba lagi.');
            for (const h of hasil) await tandai(h.item, !h.ok);
            const rusak = hasil.filter(h => !h.ok).map(h => h.item.nama);
            tombol.disabled = false;
            simpanAsli();
            if (rusak.length) drvPesan('⚠️ ' + rusak.length + ' audio rusak dan akan dilompati: ' + rusak.join(', '), '#ffb27d');
        } catch (err) {
            radPesan('Siaran belum dimulai: ' + err.message, '#ff6b6b');
            tombol.disabled = false;
        } finally {
            clearInterval(tayang);
            cfgDb('persiapan').remove().catch(() => {});
            sibukSiap = false;
        }
    };

    // ================= CEK SELAMA SIARAN =================
    const dicek = {};
    let sedangCek = false;
    async function jaga() {
        const user = firebase.auth().currentUser;
        if (sedangCek || !siar || !user || user.isAnonymous || !drvLagu) return;
        sedangCek = true;
        try {
            const o = RadioAdmin.opsi(), antre = [];
            let t = RadioAdmin.sekarang();
            // yang sedang diputar + beberapa berikutnya
            for (let n = 0; n < 8 && antre.length < 4; n++) {
                const x = RadioJadwal.hitung(o, t);
                if (!x) break;
                if (x.jenis === 'lagu') antre.push({ id: x.item.id, jenis: 'lagu' });
                t = x.mulai + x.durMs + 5;
            }
            // lagu rusak dicoba lagi, siapa tahu sudah normal
            drvDaftar().filter(l => l.rusak === true && l.pakai === true).forEach(l => antre.push({ id: l.id, jenis: 'lagu', rusak: true }));
            for (const it of antre) {
                const data = drvLagu[it.id];
                const jeda = it.rusak ? CEK_ULANG_RUSAK : CEK_ULANG_AKTIF;
                if (!data || Date.now() - (dicek[it.id] || 0) < jeda) continue;
                dicek[it.id] = Date.now();
                await tandai(it, !(await bisaDiputar(alamat(Object.assign({ id: it.id }, data)))));
            }
        } catch (e) { console.error(e); }
        sedangCek = false;
    }

    // ================= TAMPILAN PLAYLIST =================
    let kotak = null, wadah = null, ringkas = null, cekSemua = null;
    function pasangTampilan() {
        const urutan = radEl('drv-urutan');
        const grup = urutan && urutan.closest('.admin-form-group');
        const judulJeda = Array.from(document.querySelectorAll('#tab-radio h3')).find(h => h.textContent.indexOf('Jeda') !== -1);
        if (!grup || !judulJeda || kotak) return;

        const atas = el('div', 'background:#1a1a1a; border-left:3px solid #53fc18; border-radius:8px; padding:10px 12px; margin:0 0 12px; font-size:13px; line-height:1.6;');
        const lbl = el('label', 'display:flex; gap:8px; align-items:center; cursor:pointer;');
        cekSemua = el('input'); cekSemua.type = 'checkbox';
        cekSemua.onchange = () => cfgDb('semuaSiar').set(cekSemua.checked).catch(gagalSimpan);
        lbl.append(cekSemua, el('strong', '', '📡 Siarkan "Semua Lagu" (daftar utama di bawah)'));
        ringkas = el('div', 'color:#999; font-size:12px; margin-top:4px;');
        atas.append(lbl, ringkas);
        grup.parentNode.insertBefore(atas, grup);

        kotak = el('div', 'margin-top:26px;');
        kotak.append(el('h4', 'margin:0 0 6px;', '🎼 Playlist'));
        kotak.append(el('div', 'font-size:12px; color:#999; margin-bottom:10px; line-height:1.6;',
            'Lagu di playlist tetap ada di daftar utama. Agar HANYA playlist yang disiarkan, hilangkan centang "Siarkan Semua Lagu". Lagu yang ada di beberapa playlist hanya diputar sekali per putaran.'));
        const baris = el('div', 'display:flex; gap:8px; margin-bottom:10px;');
        const nama = el('input', 'flex:1; min-width:0; margin:0;'); nama.type = 'text'; nama.maxLength = 60; nama.placeholder = 'Nama playlist baru...';
        baris.append(nama, tombolJeda('➕ Buat', 'Buat playlist', 'btn-edit', () => {
            const n = nama.value.trim();
            if (!n) return drvPesan('Isi nama playlist dulu.', '#ff6b6b');
            const id = 'p' + Date.now().toString(36);
            cfgDb('playlist/' + id).set({ nama: n, siar: false, urutan: Date.now() }).then(() => { nama.value = ''; }).catch(gagalSimpan);
        }));
        wadah = el('div');
        kotak.append(baris, wadah);
        judulJeda.parentNode.insertBefore(kotak, judulJeda);
    }

    function tukar(path, daftar, i, arah, nilai) {
        const j = i + arah;
        if (j < 0 || j >= daftar.length) return;
        const baru = daftar.slice(); const x = baru[i]; baru[i] = baru[j]; baru[j] = x;
        const u = {}; baru.forEach((v, n) => { u[nilai(v)] = n + 1; });
        cfgDb(path).update(u).catch(gagalSimpan);
    }

    function lipat(kunci, judul, isi) {
        const d = el('details', 'margin-top:8px;');
        const s = el('summary', 'cursor:pointer; font-size:12px; color:#ff914d;', judul);
        const badan = el('div', 'margin-top:6px;');
        d.append(s, badan);
        const muat = () => { if (!badan.firstChild) isi(badan); };   // digambar hanya saat dibuka (hemat RAM)
        if (buka.has(kunci)) { d.open = true; muat(); }
        d.addEventListener('toggle', () => { if (d.open) { buka.add(kunci); muat(); } else { buka.delete(kunci); badan.textContent = ''; } });
        return d;
    }

    function gambar() {
        pasangTampilan();
        if (!kotak) return;
        cekSemua.checked = semuaSiar;
        const semua = drvDaftar(), peta = {};
        semua.forEach(t => { peta[t.id] = t; });
        const kena = RadioJadwal.pilih(semua.filter(t => t.pakai === true && t.dur > 0), cfgPilih());
        const rusak = kena.filter(t => t.rusak === true).length;
        ringkas.textContent = 'Yang akan disiarkan: ' + (kena.length - rusak) + ' lagu' + (rusak ? ' • ⛔ ' + rusak + ' rusak (dilompati)' : '') + '.';

        const gulir = window.scrollY;
        wadah.textContent = '';
        const pls = daftarPl();
        if (!pls.length) wadah.append(el('div', 'font-size:13px; color:#bbb;', 'Belum ada playlist.'));
        pls.forEach((p, pi) => {
            const ids = isiPl(p).filter(id => peta[id]);
            const kartu = el('div', 'flex-direction:column; align-items:stretch; gap:6px;'); kartu.className = 'list-item';
            const kepala = el('div', 'display:flex; gap:10px; justify-content:space-between; align-items:center; flex-wrap:wrap;');
            kepala.append(el('strong', 'font-size:14px; overflow-wrap:anywhere;', '🎼 ' + p.nama + ' (' + ids.length + ' lagu)'));
            const l = el('label', 'display:flex; gap:6px; align-items:center; font-size:12px; cursor:pointer;');
            const c = el('input'); c.type = 'checkbox'; c.checked = p.siar === true;
            c.onchange = () => cfgDb('playlist/' + p.id + '/siar').set(c.checked).catch(gagalSimpan);
            l.append(c, document.createTextNode('Disiarkan'));
            kepala.append(l);
            const aksi = el('div', 'display:flex; gap:6px; flex-wrap:wrap;');
            const geserPl = arah => tukar('playlist', pls, pi, arah, v => v.id + '/urutan');
            aksi.append(
                tombolJeda('▲', 'Naikkan playlist', 'btn-edit', () => geserPl(-1), pi === 0),
                tombolJeda('▼', 'Turunkan playlist', 'btn-edit', () => geserPl(1), pi === pls.length - 1),
                tombolJeda('✏️', 'Ganti nama', 'btn-edit', () => {
                    const n = prompt('Nama playlist:', p.nama);
                    if (n && n.trim()) cfgDb('playlist/' + p.id + '/nama').set(n.trim().slice(0, 60)).catch(gagalSimpan);
                }),
                tombolJeda('🗑️', 'Hapus playlist', 'btn-edit', async () => {
                    const ya = await tampilKonfirmasi('Hapus playlist "' + p.nama + '"? Lagunya TIDAK ikut terhapus.', { judul: 'Hapus playlist', ya: 'Hapus', bahaya: true });
                    if (ya) cfgDb('playlist/' + p.id).remove().catch(gagalSimpan);
                })
            );
            const isi = lipat('isi:' + p.id, 'Lihat isi playlist', badan => {
                if (!ids.length) return badan.append(el('div', 'font-size:12px; color:#999;', 'Masih kosong. Buka "Pilih lagu" di bawah.'));
                ids.forEach((id, i) => {
                    const t = peta[id];
                    const r = el('div', 'display:flex; gap:6px; align-items:center; flex-wrap:wrap; padding:6px 0; border-top:1px solid #333; font-size:12px;');
                    r.append(el('span', 'flex:1 1 150px; min-width:0; overflow-wrap:anywhere;', (i + 1) + '. ' + (t.title || 'Tanpa judul') + ' — ' + (t.artist || '') + (t.rusak ? ' ⛔ rusak' : '')));
                    const lp = el('label', 'display:flex; gap:4px; align-items:center; cursor:pointer;');
                    const cp = el('input'); cp.type = 'checkbox'; cp.checked = t.pakai === true;
                    cp.onchange = () => drvUbahPakai(id, cp.checked);
                    lp.append(cp, document.createTextNode('Diputar'));
                    const geser = arah => tukar('playlist/' + p.id + '/lagu', ids, i, arah, v => v);
                    r.append(lp,
                        tombolJeda('▲', 'Naikkan', 'btn-edit', () => geser(-1), i === 0),
                        tombolJeda('▼', 'Turunkan', 'btn-edit', () => geser(1), i === ids.length - 1),
                        tombolJeda('✖', 'Keluarkan dari playlist ini', 'btn-edit', () => cfgDb('playlist/' + p.id + '/lagu/' + id).remove().catch(gagalSimpan)));
                    badan.append(r);
                });
            });
            const pilih = lipat('pilih:' + p.id, '➕ Pilih lagu untuk playlist ini', badan => {
                const cari = el('input'); cari.type = 'text'; cari.placeholder = '🔍 Cari judul / artis...'; cari.value = cariPl[p.id] || '';
                const list = el('div', 'max-height:260px; overflow:auto;');
                const baris = semua.map(t => {
                    const lb = el('label', 'display:flex; gap:8px; align-items:center; padding:5px 0; font-size:12px; cursor:pointer;');
                    const cb = el('input'); cb.type = 'checkbox'; cb.checked = !!(p.lagu && p.lagu[t.id]);
                    cb.onchange = () => cfgDb('playlist/' + p.id + '/lagu/' + t.id).set(cb.checked ? Date.now() : null).catch(gagalSimpan);
                    const teks = (t.title || 'Tanpa judul') + ' — ' + (t.artist || '');
                    lb.append(cb, el('span', '', teks));
                    list.append(lb);
                    return { lb: lb, teks: teks.toLowerCase() };
                });
                const saring = () => { cariPl[p.id] = cari.value; const k = cari.value.toLowerCase(); baris.forEach(b => { b.lb.style.display = b.teks.indexOf(k) === -1 ? 'none' : 'flex'; }); };
                cari.oninput = saring; saring();
                badan.append(cari, list);
            });
            kartu.append(kepala, aksi, isi, pilih);
            wadah.append(kartu);
        });
        window.scrollTo(0, gulir);
    }

    const gambarDrvSebelum = window.gambarDrv;
    window.gambarDrv = function () {
        const r = gambarDrvSebelum.apply(this, arguments);
        try { gambar(); } catch (e) { console.error(e); }
        return r;
    };

    // ================= FOTO THUMBNAIL -> GOOGLE DRIVE =================
    function folderThumb() {
        const sudah = radData.driveThumbFolderId;
        const buat = () => drvApi('https://www.googleapis.com/drive/v3/files?fields=id', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: 'LUVIA THUMBNAIL', mimeType: 'application/vnd.google-apps.folder' })
        }).then(f => cfgDb('driveThumbFolderId').set(f.id).then(() => { radData.driveThumbFolderId = f.id; return f.id; }));
        if (!sudah) return buat();
        return drvApi('https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(sudah) + '?fields=id,trashed')
            .then(f => (f && !f.trashed) ? f.id : buat())
            .catch(err => (err.kode === 404 ? buat() : Promise.reject(err)));
    }
    window.unggahFotoRadio = async function (input, idTujuan) {
        const berkas = input.files && input.files[0];
        if (!berkas) return;
        const batal = teks => { input.value = ''; radPesan(teks, '#ff6b6b'); };
        if (!/^image\/(jpeg|png|webp)$/.test(berkas.type)) return batal('Pilih foto .jpg, .png, atau .webp.');
        if (berkas.size > 5 * 1024 * 1024) return batal('Ukuran foto maksimal 5 MB.');
        if (!drvToken || Date.now() >= drvTokenSampai) return batal('Tekan dulu "Hubungkan Google Drive" (di bagian lagu), lalu pilih fotonya lagi.');
        radUnggah++;
        radEl('rad-simpan').disabled = true;
        radPesan('Mengupload foto ke Google Drive...');
        try {
            const folder = await folderThumb();
            const f = await drvKirim(berkas, berkas.type, folder, berkas.name.replace(/[\r\n]/g, ' ').slice(0, 150), document.createElement('div'));
            await drvApi('https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(f.id) + '/permissions?fields=id', {
                method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ role: 'reader', type: 'anyone' })
            });
            radEl(idTujuan).value = 'https://drive.google.com/thumbnail?id=' + f.id + '&sz=w1280';
            pratinjauRadio();
            radPesan('✅ Foto terupload ke folder LUVIA THUMBNAIL. Tekan Simpan agar dipakai.', '#53fc18');
        } catch (err) { radPesan('Upload gagal: ' + err.message, '#ff6b6b'); }
        input.value = '';
        radUnggah--;
        if (!radUnggah) radEl('rad-simpan').disabled = false;
    };

    // ================= LINK GOOGLE DRIVE =================
    const tambahAsli = window.drvTambahLink;
    window.drvTambahLink = async function () {
        const url = radEl('drv-link').value.trim();
        const m = /^https:\/\/(?:drive|docs)\.google\.com\/(?:file\/d\/|(?:open|uc)\?(?:[^#]*&)?id=)([A-Za-z0-9_-]{10,100})/.exec(url);
        if (!m) return tambahAsli();
        const id = m[1], judul = radEl('drv-link-judul').value.trim();
        if (!judul) return drvPesan('Isi judul lagu dulu.', '#ff6b6b');
        if (!drvLagu) return drvPesan('Daftar lagu belum selesai dimuat. Tunggu sebentar.', '#ff6b6b');
        if (drvLagu[id]) return drvPesan('File Drive ini sudah ada di daftar lagu.', '#ff6b6b');
        const tombol = radEl('drv-link-tambah'); tombol.disabled = true;
        drvPesan('Memeriksa file Google Drive...');
        try {
            const urutan = drvDaftar().reduce((a, x) => Math.max(a, x.urutan || 0), 0) + 1;
            await drvRef(id).set({ src: 'drive', luar: true, title: judul.slice(0, 120), artist: (radEl('drv-link-artis').value.trim() || 'Tidak diketahui').slice(0, 120), dur: 0, pakai: false, urutan: urutan, tambah: firebase.database.ServerValue.TIMESTAMP });
            try {
                const dur = await ukurDurasi('/api/audio?id=' + encodeURIComponent(id));
                await drvRef(id).update({ dur: dur, pakai: true });
            } catch (e) {
                await drvRef(id).remove();
                throw new Error('File tidak bisa diputar. Pastikan aksesnya "Siapa saja yang memiliki link", berupa file audio, dan di bawah 30 MB.');
            }
            radEl('drv-link').value = ''; radEl('drv-link-judul').value = ''; radEl('drv-link-artis').value = '';
            drvPesan('✅ Lagu dari Google Drive ditambahkan.', '#53fc18');
        } catch (err) { drvPesan('Gagal: ' + err.message, '#ff6b6b'); }
        tombol.disabled = false;
    };
    const hapusAsli = window.drvHapus;
    window.drvHapus = async function (t) {
        if (!t.luar) return hapusAsli(t);
        const ya = await tampilKonfirmasi('Hapus "' + (t.title || 'lagu ini') + '" dari daftar? File di Google Drive tidak disentuh.', { judul: 'Hapus lagu', ya: 'Hapus', bahaya: true });
        if (ya) drvRef(t.id).remove().catch(gagalSimpan);
    };

    // ================= MULAI =================
    function pantau() {
        if (terpantau) return;
        terpantau = true;
        const db = firebase.database();
        db.ref('.info/serverTimeOffset').on('value', s => { offset = Number(s.val()) || 0; });
        db.ref('radio_config').on('value', s => {
            const c = s.val() || {};
            playlist = c.playlist || {};
            semuaSiar = c.semuaSiar !== false;
            siar = c.aktif === true;
            if (drvLagu) try { gambar(); } catch (e) { console.error(e); }
        });
        setInterval(jaga, 15000);
    }
    const muatAsli = window.muatRadioAdmin;
    window.muatRadioAdmin = function () { const r = muatAsli.apply(this, arguments); pantau(); return r; };
    // Pemeriksaan selama siaran juga jalan walau tab Station tidak dibuka
    firebase.auth().onAuthStateChanged(u => {
        if (!u || u.isAnonymous) return;
        const tunggu = setInterval(() => {
            if (document.getElementById('admin-dashboard').offsetParent === null) return;
            clearInterval(tunggu);
            window.muatRadioAdmin();
        }, 2000);
    });
})();
