// ============================================================
// TAMBAHAN HALAMAN ADMIN (dimuat paling bawah di admin.html)
//  1. Antrean per putaran: lagu yang sedang diputar tidak meloncat
//  2. Audio CLOSING saat siaran dimatikan
//  3. Login admin hanya 1 perangkat
// ============================================================

// ---------- DATA RADIO ----------
const RadioAdmin = (function () {
    let cfg = null, lagu = null, jeda = null, offset = 0, jejak = '', opsiLalu = null, mulaiPantau = false;
    const sekarang = () => Date.now() + offset;
    const urut = (a, b) => (a.urutan || 0) - (b.urutan || 0) || String(a.id).localeCompare(String(b.id));
    const daftar = obj => Object.keys(obj || {}).filter(id => obj[id] && typeof obj[id] === 'object').map(id => Object.assign({ id: id }, obj[id])).sort(urut);

    function opsi() {
        const c = cfg || {}, j = jeda || {};
        return {
            epoch: Number(c.mulai) || 0,
            urutan: c.urutan === 'acak' ? 'acak' : 'urut',
            lagu: RadioJadwal.pilih(daftar(lagu).filter(t => t.pakai === true && t.dur > 0 && t.rusak !== true), c),
            rusak: daftar(lagu).reduce((m, t) => { if (t.rusak === true) m[t.id] = true; return m; }, {}),
            jeda: { aktif: j.aktif === true, mode: j.mode === 'semua' ? 'semua' : 'bergantian', daftar: daftar(j.daftar).filter(x => x.pakai === true && x.dur > 0 && !x.closing) },
            antrean: c.antrean || null,
            tutup: c.tutup || null
        };
    }
    function audioClosing() { return daftar((jeda || {}).daftar).find(x => x.closing === true && x.dur > 0) || null; }

    // Daftar berubah saat siaran aktif -> simpan titik pegangan baru
    function periksa() {
        if (!cfg || !lagu || !jeda) return;
        const o = opsi();
        const baru = JSON.stringify([o.urutan, o.lagu.map(l => [l.id, l.dur, l.urutan]), o.jeda.aktif, o.jeda.mode, o.jeda.daftar.map(x => [x.id, x.dur, x.urutan])]);
        const lama = opsiLalu;
        const berubah = jejak && baru !== jejak;
        jejak = baru; opsiLalu = o;
        if (!berubah || cfg.aktif !== true || !lama) return;
        const a = RadioJadwal.jangkar(Object.assign({}, lama, { antrean: o.antrean }), o, sekarang());
        if (!a) return;
        opsiLalu = Object.assign({}, o, { antrean: a });
        firebase.database().ref('radio_config/antrean').set(a).catch(e => alert('Antrean radio gagal disimpan: ' + e.message));
    }

    function pantau() {
        if (mulaiPantau) return;
        mulaiPantau = true;
        const db = firebase.database();
        db.ref('.info/serverTimeOffset').on('value', s => { offset = Number(s.val()) || 0; });
        db.ref('radio_config').on('value', s => { cfg = s.val() || {}; periksa(); });
        db.ref('radio_tracks').on('value', s => { lagu = s.val() || {}; periksa(); });
        db.ref('radio_jeda').on('value', s => { jeda = s.val() || {}; periksa(); });
    }

    // Dipanggil dari simpanRadio() tepat sebelum disimpan
    function lengkapi(data, sebelum) {
        if (!cfg || !lagu || !jeda) throw new Error('Data radio belum selesai dimuat. Tunggu sebentar lalu simpan lagi.');
        if (data.aktif && sebelum.aktif !== true) {
            const o = opsi();
            const lalu = o.tutup ? RadioJadwal.riwayat(o, sekarang(), 2000) : [];
            data.antrean = RadioJadwal.jangkarAwal(opsi(), sekarang());
            if (data.antrean) data.antrean.riwayat = lalu.map(v => ({ title: v.lagu.title || '', artist: v.lagu.artist || '', mulai: v.mulai }));
            data.tutup = null;
        } else if (!data.aktif && sebelum.aktif === true) {
            const o = opsi();
            o.tutup = null;
            data.tutup = RadioJadwal.penutup(o, sekarang(), audioClosing());
        }
    }

    return { pantau: pantau, lengkapi: lengkapi, opsi: opsi, sekarang: sekarang, closing: audioClosing };
})();

// Pratinjau "Sedang disiarkan" memakai mesin jadwal yang sama dengan pendengar
drvPerbaruiSedang = function () {
    const e = radEl('drv-sedang');
    if (!e || radEl('tab-radio').offsetParent === null) return;
    const o = RadioAdmin.opsi();
    const t = RadioAdmin.sekarang();
    const menutup = radData.aktif !== true && o.tutup && t < o.tutup.selesai;
    if (radData.aktif !== true && !menutup) { e.textContent = 'Siaran NONAKTIF (offline).'; return; }
    const x = RadioJadwal.hitung(o, t);
    if (!x) { e.textContent = 'Sedang disiarkan: -'; return; }
    const nama = x.jenis === 'lagu' ? '🎵 ' + (x.item.title || 'Tanpa judul') : (x.jenis === 'closing' ? '🏁 Closing: ' : '🔔 Jeda: ') + (x.item.nama || 'audio');
    e.textContent = 'Sedang disiarkan: ' + nama + ' (' + drvMenit(x.offsetMs / 1000) + ' / ' + drvMenit(x.durMs / 1000) + ')' +
        (menutup ? ' | ⏳ siaran offline dalam ' + drvMenit((o.tutup.selesai - t) / 1000) : '');
};

// Tombol "Jadikan Closing" di daftar audio jeda
const gambarJedaAsli = gambarJeda;
gambarJeda = function () {
    gambarJedaAsli();
    const semua = daftarJeda();
    const kartu = radEl('jeda-list').children;
    semua.forEach((item, i) => {
        if (!kartu[i]) return;
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'btn-edit';
        b.textContent = item.closing ? '🏁 CLOSING (batalkan)' : '🏁 Jadikan Closing';
        if (item.closing) { kartu[i].style.borderLeft = '4px solid #ff914d'; b.style.background = '#ff914d'; b.style.color = '#111'; }
        b.onclick = () => {
            const ubah = {};
            semua.forEach(x => { if (x.closing) ubah['daftar/' + x.id + '/closing'] = null; });
            if (!item.closing) ubah['daftar/' + item.id + '/closing'] = true;
            jedaRef().update(ubah).then(() => jedaPesan('✅ Setelan closing tersimpan.', '#53fc18')).catch(jedaGagal);
        };
        kartu[i].lastElementChild.appendChild(b);
    });
    // contoh urutan tidak menyertakan audio closing
    const dipakai = semua.filter(x => x.pakai !== false && !x.closing).map(x => x.nama || 'Tanpa nama');
    const penutup = semua.find(x => x.closing);
    radEl('jeda-urutan').textContent = contohUrutanJeda(jedaData.aktif === true, jedaData.mode, dipakai, 3).join('  →  ') + '  → ...' +
        (penutup ? '  |  Saat siaran dimatikan: selesaikan yang diputar → 🏁 ' + (penutup.nama || 'closing') + ' → offline' : '');
};

// ---------- LOGIN ADMIN HANYA 1 PERANGKAT ----------
(function () {
    const KUNCI_ID = 'luvia_admin_perangkat';
    function idPerangkat() {
        let id = localStorage.getItem(KUNCI_ID);
        if (!id) { id = 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10); localStorage.setItem(KUNCI_ID, id); }
        return id;
    }
    let dikunci = false;
    function kunci() {
        if (dikunci) return;
        dikunci = true;
        sessionStorage.setItem('luvia_terkunci', '1');
        document.getElementById('admin-dashboard').style.display = 'none';
        firebase.auth().signOut().then(() => location.reload());
    }

    const checkLoginAsli = checkLogin;
    checkLogin = function () {
        sessionStorage.setItem('luvia_klaim', '1');    // login dengan kata sandi = perangkat ini mengambil alih
        checkLoginAsli();
    };

    const bukaDashboardAsli = bukaDashboard;
    bukaDashboard = function () {
        if (dashboardTerbuka) return;
        const user = firebase.auth().currentUser;
        const ref = firebase.database().ref('admin_sesi/' + user.uid);
        const saya = idPerangkat();
        const klaim = sessionStorage.getItem('luvia_klaim') === '1';
        const ambil = () => ref.set({ perangkat: saya, waktu: firebase.database.ServerValue.TIMESTAMP });

        ref.once('value').then(snap => {
            const lama = snap.val();
            if (!klaim && lama && lama.perangkat !== saya) { kunci(); return null; }
            return ambil().then(() => {
                sessionStorage.removeItem('luvia_klaim');
                bukaDashboardAsli();
                RadioAdmin.pantau();
                ref.on('value', s => { const v = s.val(); if (v && v.perangkat !== saya) kunci(); });
            });
        }).catch(err => {
            tombolLogin(false);
            pesanLogin('Gagal memeriksa sesi perangkat: ' + err.message + ' (pastikan Rules "admin_sesi" sudah dipasang).');
        });
    };

    document.addEventListener('DOMContentLoaded', () => {
        if (sessionStorage.getItem('luvia_terkunci') === '1') {
            sessionStorage.removeItem('luvia_terkunci');
            pesanLogin('🔒 Terkunci: akun admin baru saja login di perangkat lain.');
        }
    });
})();


// TANDA PENGENAL KANAL (nama & deskripsi) -> videos.html & posts.html. Disimpan di site_settings/kanal
function muatKanalAdmin() {
    firebase.database().ref('site_settings/kanal').once('value').then(function (s) {
        var d = s.val() || {};
        document.getElementById('kn-nama').value = d.nama || '';
        document.getElementById('kn-desk').value = d.desk || '';
        document.getElementById('kn-desk-posts').value = d.deskPosts || '';
        document.getElementById('kn-status').innerText = s.exists()
            ? 'Pengaturan tersimpan sedang dipakai website.'
            : 'Belum ada pengaturan: website memakai tulisan bawaan.';
    }).catch(function (e) { alert('Gagal memuat: ' + e.message); });
}

function simpanKanalAdmin() {
    var nama = document.getElementById('kn-nama').value.trim().slice(0, 60);
    var desk = document.getElementById('kn-desk').value.trim().slice(0, 600);
    var deskPosts = document.getElementById('kn-desk-posts').value.trim().slice(0, 600);
    var d = {};
    if (nama) d.nama = nama;
    if (desk) d.desk = desk;
    if (deskPosts) d.deskPosts = deskPosts;
    var ref = firebase.database().ref('site_settings/kanal');
    var proses = Object.keys(d).length ? ref.set(d) : ref.remove();
    proses.then(function () {
        alert('Tersimpan! Buka halaman Videos / Posts lalu muat ulang.');
        muatKanalAdmin();
    }).catch(function (e) { alert('Gagal menyimpan: ' + e.message); });
}

function resetKanalAdmin() {
    if (!confirm('Kembalikan nama dan deskripsi ke bawaan?')) return;
    firebase.database().ref('site_settings/kanal').remove().then(function () {
        alert('Dikembalikan ke bawaan.');
        muatKanalAdmin();
    }).catch(function (e) { alert('Gagal: ' + e.message); });
}


// === Muat tambahan: Selengkapnya, total durasi, export Excel, suka/tidak suka ===
(function () {
    var s = document.createElement('script');
    s.src = 'admin-musik-reaksi.js';
    document.body.appendChild(s);
})();
