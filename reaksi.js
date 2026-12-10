/* =====================================================================
   reaksi.js  -  Tombol Suka / Tidak Suka + Bagikan (LUVIA STUDIO TV)  [VERSI 2]
   Cara suara: per pengguna (uid + nama) seperti Rating & Ulasan
   Dipakai oleh: watch.html, livestream.html, radio.html
   Cukup dipasang dengan 1 baris:  <script src="reaksi.js"></script>
   (taruh tepat sebelum </body>, di bawah videos-data.js)
   ===================================================================== */
(function () {
    'use strict';

    var P = (location.pathname || '').toLowerCase();
    var JENIS = /livestream/.test(P) ? 'live' : /radio/.test(P) ? 'radio' : /watch/.test(P) ? 'video' : '';
    if (!JENIS) return;
    if (document.getElementById('reaksi-grup')) return;          // jangan dipasang dua kali
    if (typeof firebase === 'undefined' || !firebase.apps || !firebase.apps.length) {
        console.warn('reaksi.js: Firebase belum siap, tombol suka tidak dipasang.');
        return;
    }

    var ADMIN = (typeof IS_ADMIN_BROWSER !== 'undefined') && IS_ADMIN_BROWSER === true;

    function bersih(s) { return String(s).replace(/[.#$\[\]\/]/g, '_').slice(0, 80); }
    var ID = JENIS === 'live' ? 'livestream'
           : JENIS === 'radio' ? 'radio'
           : bersih(new URLSearchParams(location.search).get('id') || 'video1');

    function elJudul() {
        return document.getElementById(JENIS === 'live' ? 'live-player-title' : JENIS === 'radio' ? 'rd-judul' : 'player-title');
    }
    function judulSekarang() {
        var e = elJudul();
        var t = e ? (e.textContent || '').trim() : '';
        return (t || document.title || ID).slice(0, 150);
    }
    function toast(pesan) {
        if (typeof tampilToast === 'function') tampilToast(pesan); else alert(pesan);
    }
    function uidSaya() {
        try { if (typeof idPengguna === 'function') return idPengguna(); } catch (e) {}
        try {
            var k = localStorage.getItem('luvia_uid_pengguna');
            if (!k) { k = 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); localStorage.setItem('luvia_uid_pengguna', k); }
            return k;
        } catch (e) { return 'u-tamu'; }
    }
    function namaSaya() { try { return (typeof ambilNama === 'function' ? ambilNama() : '') || ''; } catch (e) { return ''; } }
    function angka(n) {
        n = Number(n) || 0;
        if (n >= 1000000) return (n / 1000000).toFixed(1).replace('.', ',').replace(',0', '') + ' jt';
        if (n >= 1000) return (n / 1000).toFixed(1).replace('.', ',').replace(',0', '') + ' rb';
        return String(n);
    }

    var SVG_SUKA = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 11v9H4a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1h3zm0 0 4-7a2 2 0 0 1 2 2v3h5.2a2 2 0 0 1 1.96 2.4l-1.3 6A2 2 0 0 1 16.9 19H7"/></svg>';
    var SVG_TIDAK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M17 13V4h3a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1h-3zm0 0-4 7a2 2 0 0 1-2-2v-3H5.8a2 2 0 0 1-1.96-2.4l1.3-6A2 2 0 0 1 7.1 5H17"/></svg>';
    var SVG_BAGIKAN = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/></svg>';

    function mulai() {
        var db = firebase.database();
        var ref = db.ref('video_reaksi/' + ID);

        // ---------- Tombol ----------
        var grup = document.createElement('div');
        grup.className = 'rx-grup'; grup.id = 'reaksi-grup';
        grup.innerHTML =
            '<button type="button" class="rx-btn rx-suka" aria-label="Suka" title="Suka">' + SVG_SUKA + '<span class="rx-n">0</span></button>' +
            '<button type="button" class="rx-btn rx-tidak" aria-label="Tidak suka" title="Tidak suka">' + SVG_TIDAK + '<span class="rx-n" hidden>0</span></button>';
        var bSuka = grup.querySelector('.rx-suka'), bTidak = grup.querySelector('.rx-tidak');
        var nSuka = bSuka.querySelector('.rx-n'), nTidak = bTidak.querySelector('.rx-n');
        if (ADMIN) nTidak.hidden = false;        // jumlah tidak suka hanya terlihat di mode admin

        var UID = uidSaya();
        var saya = '';                         // pilihan pengguna ini: '', 'suka', 'tidak' (dibaca dari database)
        function gambar() {
            var s = saya;
            bSuka.classList.toggle('aktif', s === 'suka');
            bTidak.classList.toggle('aktif', s === 'tidak');
            bSuka.setAttribute('aria-pressed', s === 'suka');
            bTidak.setAttribute('aria-pressed', s === 'tidak');
        }

        // ---------- Pasang di halaman ----------
        var bagikan = null;
        if (JENIS === 'video') {
            var wadah = document.getElementById('aksi-container');
            if (!wadah) return;
            wadah.insertBefore(grup, wadah.firstChild);
        } else {
            var meta = document.querySelector('.wp-main > .wp-meta') || document.querySelector('.wp-meta');
            if (!meta) return;
            var bar = document.createElement('div');
            bar.className = 'wp-actions rx-bar'; bar.id = 'aksi-' + JENIS;
            bagikan = document.createElement('button');
            bagikan.type = 'button'; bagikan.className = 'wp-btn rx-bagikan';
            bagikan.innerHTML = SVG_BAGIKAN + ' Bagikan';
            bar.appendChild(grup); bar.appendChild(bagikan);
            meta.parentNode.insertBefore(bar, meta.nextSibling);
            bagikan.onclick = function () {
                var url = location.href.split('#')[0];
                var judul = judulSekarang();
                if (navigator.share) {
                    navigator.share({ title: judul, url: url }).catch(function () {});
                } else if (navigator.clipboard && navigator.clipboard.writeText) {
                    navigator.clipboard.writeText(url).then(function () { toast('Link disalin'); }, function () { window.prompt('Salin link ini:', url); });
                } else { window.prompt('Salin link ini:', url); }
            };
        }

        // ---------- Livestream & radio: hanya tampil saat siaran aktif ----------
        function siaranAktif() {
            if (JENIS === 'radio') {
                var st = document.getElementById('rd-stage');
                return !!st && st.classList.contains('is-online');
            }
            if (JENIS === 'live') {
                var cs = document.getElementById('live-chat-section'), ls = document.getElementById('lc-status');
                return !!cs && cs.style.display !== 'none' && !!ls && ls.classList.contains('on');
            }
            return true;
        }
        function atur() { if (JENIS !== 'video') grup.hidden = !siaranAktif(); }
        if (JENIS !== 'video') { atur(); setInterval(atur, 1000); }

        // ---------- Hitungan (satu catatan per pengguna: video_reaksi/<id>/<uid>) ----------
        ref.on('value', function (s) {
            var v = s.val() || {}, ns = 0, nt = 0;
            Object.keys(v).forEach(function (k) {
                var x = v[k];
                if (!x || typeof x !== 'object') return;      // abaikan data lama berupa angka
                if (x.v === 'suka') ns++; else if (x.v === 'tidak') nt++;
            });
            var mine = v[UID];
            saya = (mine && typeof mine === 'object' && (mine.v === 'suka' || mine.v === 'tidak')) ? mine.v : '';
            nSuka.textContent = angka(ns);
            nTidak.textContent = angka(nt);
            gambar();
        });
        gambar();

        function pilih(baru) {
            saya = baru; gambar();
            var r = ref.child(UID);
            var tugas;
            if (!baru) tugas = r.remove();
            else {
                var d = { v: baru, waktu: Date.now() };
                var nm = namaSaya(); if (nm) d.nama = nm;
                tugas = r.set(d);
            }
            tugas.catch(function (err) { console.error('Gagal menyimpan reaksi:', err); toast('Maaf, pilihanmu belum tersimpan.'); });
        }

        bSuka.onclick = function () { pilih(saya === 'suka' ? '' : 'suka'); };
        bTidak.onclick = function () {
            var baru = saya === 'tidak' ? '' : 'tidak';
            pilih(baru);
            if (baru === 'tidak') bukaPopup();
        };

        // ---------- Pop up permintaan maaf (isi tidak wajib) ----------
        var popup = null;
        function tutupPopup() { if (popup) { popup.remove(); popup = null; document.removeEventListener('keydown', tombolEsc); } }
        function tombolEsc(e) { if (e.key === 'Escape') tutupPopup(); }
        function bukaPopup() {
            if (popup) return;
            popup = document.createElement('div');
            popup.className = 'rx-overlay';
            popup.innerHTML =
                '<div class="rx-modal" role="dialog" aria-modal="true" aria-labelledby="rx-judul">' +
                '<h3 id="rx-judul">Mohon maaf 🙏</h3>' +
                '<p>Mohon maaf jika ' + (JENIS === 'radio' ? 'siaran' : 'tayangan') + ' ini kurang berkenan. ' +
                'Apa yang harus kami lakukan atau perbaiki agar bisa lebih baik lagi?</p>' +
                '<textarea maxlength="500" rows="4" placeholder="Tulis masukanmu di sini (tidak wajib diisi)..."></textarea>' +
                '<div class="rx-modal-aksi"><button type="button" class="rx-lewati">Lewati</button>' +
                '<button type="button" class="rx-kirim">Kirim masukan</button></div></div>';
            document.body.appendChild(popup);
            var ta = popup.querySelector('textarea');
            popup.addEventListener('click', function (e) { if (e.target === popup) tutupPopup(); });
            popup.querySelector('.rx-lewati').onclick = tutupPopup;
            popup.querySelector('.rx-kirim').onclick = function () {
                var teks = ta.value.trim();
                if (!teks) { tutupPopup(); return; }                 // kosong = tidak apa-apa
                var nama = namaSaya();
                var data = {
                    target: ID, jenis: JENIS, judul: judulSekarang(), teks: teks.slice(0, 500),
                    uid: UID, waktu: Date.now(), selesai: false
                };
                if (nama) data.nama = nama;
                this.disabled = true;
                db.ref('video_reaksi_saran').push(data).then(function () {
                    try {
                        if (typeof kirimNotifAdmin === 'function') kirimNotifAdmin({
                            tipe: 'Tidak Suka 👎', kategori: 'rating',
                            pesan: (nama || 'Pengunjung') + ' tidak suka "' + data.judul + '": "' + (typeof ringkasTeks === 'function' ? ringkasTeks(teks, 200) : teks.slice(0, 200)) + '"',
                            link: 'admin:rating'
                        });
                    } catch (e) {}
                    tutupPopup(); toast('Terima kasih, masukanmu sudah kami terima 🙏');
                }).catch(function (err) {
                    console.error(err); tutupPopup(); toast('Maaf, masukan belum terkirim. Coba lagi nanti.');
                });
            };
            document.addEventListener('keydown', tombolEsc);
            setTimeout(function () { ta.focus(); }, 50);
        }
    }

    // Muat CSS dulu supaya tombol langsung rapi
    var css = document.createElement('link');
    css.rel = 'stylesheet'; css.href = 'reaksi.css';
    var jalan = false;
    function go() { if (jalan) return; jalan = true; try { mulai(); } catch (e) { console.error('reaksi.js:', e); } }
    css.onload = go; css.onerror = go;
    document.head.appendChild(css);
    setTimeout(go, 1500);
})();
