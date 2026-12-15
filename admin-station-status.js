/* =====================================================================
   admin-station-status.js  -  tambahan untuk admin.html (tab Station)

   Menambahkan di Daftar Putar lagu (umum) DAN Daftar Putar Jeda (khusus):
   1) Status AKTIF realtime (bisa diputar lancar seperti di radio.html)
   2) Tombol Pratinjau memakai pemutar bergaya radio.html (bar di bawah layar)
   3) Edit: judul + artis (link langsung juga bisa ganti link; Drive tidak)
   4) "Kolom Tugas": semua lagu/audio yang tidak aktif dikumpulkan di satu tempat

   Status hanya dihitung di browser admin (TIDAK ditulis ke Firebase),
   jadi tidak perlu mengubah Rules Firebase dan tidak memakai kuota tulis.
   ===================================================================== */
(function () {
    'use strict';
    if (window.__stnStatusTerpasang) return;

    // ---------- PENGATURAN (boleh diubah angkanya) ----------
    var ULANG_AKTIF_MS = 15 * 60 * 1000;   // lagu yang sudah aktif dicek ulang tiap 15 menit
    var ULANG_GAGAL_MS = 2 * 60 * 1000;    // lagu yang tidak aktif dicek ulang tiap 2 menit
    var BATAS_LAMBAT_MS = 8000;            // dimuat lebih dari 8 detik = ditandai "lambat"
    var PARALEL = 20;                       // berapa lagu dicek bersamaan

    var wajib = ['drvDaftar', 'daftarJeda', 'ukurDurasi', 'drvRef', 'jedaRef', 'tombolJeda', 'gambarDrv', 'gambarJeda'];
    for (var w0 = 0; w0 < wajib.length; w0++) {
        if (typeof window[wajib[w0]] !== 'function') { console.warn('admin-station-status.js: fungsi ' + wajib[w0] + ' tidak ditemukan, tambahan dibatalkan.'); return; }
    }
    window.__stnStatusTerpasang = true;

    // Aturan alamat ini SAMA dengan radio.html
    var RE_DRIVE = /^[A-Za-z0-9_-]{10,100}$/;
    var RE_KV = /^[a-z0-9]{8,40}$/;
    var RE_HTTPS = /^https:\/\/[^\s"'<>]+$/i;

    function $(id) { return document.getElementById(id); }
    function el(tag, kelas, teks) { var e = document.createElement(tag); if (kelas) e.className = kelas; if (teks != null) e.textContent = teks; return e; }
    function dua(n) { return ('0' + n).slice(-2); }
    function jam(ms) { var d = new Date(ms); return dua(d.getHours()) + ':' + dua(d.getMinutes()) + ':' + dua(d.getSeconds()); }
    function menit(d) { return typeof window.drvMenit === 'function' ? window.drvMenit(d) : Math.floor(d / 60) + ':' + dua(Math.round(d % 60)); }

    // ---------- GAYA ----------
    var gaya = document.createElement('style');
    gaya.textContent =
        '.stn-chip{font-size:12px;line-height:1.5;padding:6px 10px;border-radius:8px;background:#1a1a1a;border-left:4px solid #666;color:#ccc;overflow-wrap:anywhere}' +
        '.stn-chip.stn-ok{border-left-color:#53fc18;color:#b8ffa0}' +
        '.stn-chip.stn-lambat,.stn-chip.stn-peringatan{border-left-color:#ffd24d;color:#ffe9a0}' +
        '.stn-chip.stn-gagal{border-left-color:#ff4d4d;color:#ffb3b3}' +
        '.stn-chip.stn-cek{border-left-color:#8c52ff;color:#cdbbff}' +
        '.stn-alasan{font-size:11px;color:#ff9c9c;margin-top:2px}' +
        '.stn-waktu{color:#888;font-size:11px;margin-left:6px}' +
        '.list-item.stn-kartu-gagal{border-left:4px solid #ff4d4d !important}' +
        '#stn-tugas{background:#1b1b1b;border:1px solid #333;border-radius:10px;padding:12px;margin:0 0 16px}' +
        '#stn-tugas h4{margin:0 0 6px;font-size:14px}' +
        '.stn-rekap{font-size:12px;color:#bbb;line-height:1.7;margin-bottom:10px}' +
        '.stn-baris{background:#222;border-left:4px solid #ff4d4d;border-radius:8px;padding:10px;margin-top:8px}' +
        '.stn-baris .stn-judul{font-size:13px;font-weight:bold;overflow-wrap:anywhere}' +
        '.stn-baris .stn-sumber{font-size:11px;color:#999;margin-top:2px}' +
        '.stn-aksi{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}' +
        '#stn-pemutar{position:fixed;left:0;right:0;bottom:0;z-index:99990;display:flex;align-items:center;gap:10px;padding:8px 12px calc(8px + env(safe-area-inset-bottom));background:#15112a;border-top:1px solid rgba(255,255,255,.14);color:#fff;box-shadow:0 -8px 24px rgba(0,0,0,.45)}' +
        '#stn-pemutar[hidden]{display:none}' +
        '#stn-p-main{width:40px;height:40px;border:0;border-radius:50%;display:grid;place-items:center;cursor:pointer;background:linear-gradient(45deg,#8c52ff,#ff914d);flex:none;padding:0}' +
        '#stn-p-main svg{width:20px;height:20px;fill:#fff}' +
        '.stn-p-info{min-width:0;flex:1 1 120px;display:flex;flex-direction:column;line-height:1.3}' +
        '.stn-p-info small{font-size:10px;font-weight:700;letter-spacing:.6px;color:#ff914d}' +
        '.stn-p-info strong{font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
        '#stn-p-seek{flex:2 1 160px;min-width:80px;accent-color:#ff914d}' +
        '#stn-p-waktu{font-size:11px;color:#bbb;white-space:nowrap}' +
        '#stn-p-vol{width:80px;accent-color:#ff914d;flex:none}' +
        '#stn-p-tutup{border:0;background:rgba(255,255,255,.12);color:#fff;border-radius:50%;width:32px;height:32px;cursor:pointer;flex:none;padding:0}' +
        '@media(max-width:640px){#stn-pemutar{flex-wrap:wrap}#stn-p-vol{display:none}#stn-p-seek{order:5;flex-basis:100%}}' +
        'html.stn-p-buka body{padding-bottom:110px}' +
        '#stn-edit-lapis{position:fixed;inset:0;z-index:99995;background:rgba(0,0,0,.7);display:flex;align-items:center;justify-content:center;padding:16px}' +
        '.stn-kotak{width:100%;max-width:460px;max-height:90vh;overflow:auto;background:#1a1a1a;border:1px solid #333;border-radius:12px;padding:18px;color:#fff}' +
        '.stn-kotak h3{margin:0 0 12px}' +
        '.stn-petunjuk{font-size:11px;color:#999;line-height:1.5;margin:4px 0 10px}';
    document.head.appendChild(gaya);

    // ---------- DAFTAR SEMUA ITEM (lagu + jeda) ----------
    function alamatLagu(t) {
        if (t.src === 'drive') return RE_DRIVE.test(t.id) ? '/api/audio?id=' + encodeURIComponent(t.id) : '';
        if (t.src === 'kv') return RE_KV.test(t.id) ? '/api/kv?id=' + encodeURIComponent(t.id) : '';
        return RE_HTTPS.test(t.url || '') ? t.url : '';
    }
    function semuaItem() {
        var out = [];
        window.drvDaftar().forEach(function (t) {
            out.push({
                kunci: 'm:' + t.id, jenis: 'lagu', id: t.id, nama: t.title || 'Tanpa judul', artis: t.artist || '',
                url: alamatLagu(t), raw: t.url || '', src: t.src || 'link', sumber: t.sumber || '',
                pakai: t.pakai === true, dur: Number(t.dur) || 0
            });
        });
        window.daftarJeda().forEach(function (j) {
            out.push({
                kunci: 'j:' + j.id, jenis: 'jeda', id: j.id, nama: j.nama || 'Tanpa nama', artis: '',
                url: RE_HTTPS.test(j.url || '') ? j.url : '', raw: j.url || '', src: j.src === 'drive' ? 'drive' : 'link', sumber: '',
                pakai: j.pakai === true, dur: Number(j.dur) || 0
            });
        });
        return out;
    }
    function petaItem() { var p = {}; semuaItem().forEach(function (it) { p[it.kunci] = it; }); return p; }
    function cariItem(kunci) { return petaItem()[kunci] || null; }

    // ---------- PEMERIKSA STATUS ----------
    var STATUS = {};      // kunci -> { url, state: 'cek' | 'ok' | 'gagal', alasan, lambat, durUkur, waktu }
    var antrean = [], jalan = 0;

    function tidur(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

    async function alasanGagal(item) {
        var url = item.url;
        if (!url) return 'Alamat audio tidak sah (cek link atau ID file-nya).';
        if (url.charAt(0) === '/' || url.indexOf(location.origin) === 0) {
            try {
                var r = await fetch(url, { headers: { Range: 'bytes=0-0' }, cache: 'no-store' });
                if (!r.ok) {
                    var tx = ''; try { tx = (await r.text()).slice(0, 110); } catch (e) {}
                    return 'Server menjawab kode ' + r.status + (tx ? ' (' + tx + ')' : '') + '.';
                }
                if (r.body && r.body.cancel) r.body.cancel();
                return 'File sampai, tetapi bukan audio yang bisa diputar (rusak atau format tidak didukung).';
            } catch (e) { return 'Tidak bisa menghubungi server website.'; }
        }
        return 'Link tidak bisa dimuat sebagai audio (link mati, diblokir, atau bukan link langsung ke file audio).';
    }

    // ---------- CEK LEWAT SERVER (dikumpulkan jadi satu kiriman) ----------
    var tunggu = [], timerKirim = null;
    var MODE = 'server';
    try { if (localStorage.getItem('luvia_mode_cek') === 'hp') MODE = 'hp'; } catch (e) {}
    var antreHp = Promise.resolve();
    function cekDiHp(url) {
        var hasil = antreHp.then(function () {
            return window.ukurDurasi(url)
                .catch(function () { return window.ukurDurasi(url); })
                .then(function () { return ''; }, function (e) { return e.message; });
        });
        antreHp = hasil;
        return hasil;
    }
    window.cekDiServer = function (url) { return MODE === 'hp' ? cekDiHp(url) : keServer(url); };

    function keServer(url) {
        return new Promise(function (ok, gagal) {
            tunggu.push({ url: url, ok: ok, gagal: gagal });
            clearTimeout(timerKirim);
            timerKirim = setTimeout(kirim, 300);
        });
    };
    async function kirim() {
        var grup = tunggu.splice(0, 20);
        if (tunggu.length) timerKirim = setTimeout(kirim, 300);
        try {
            var token = await firebase.auth().currentUser.getIdToken();
            var r = await fetch('/api/cek-lagu', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
                body: JSON.stringify({ daftar: grup.map(function (g) { return g.url; }) })
            });
            if (!r.ok) throw new Error('server menjawab kode ' + r.status);
            var d = await r.json();
            grup.forEach(function (g, i) { g.ok(d.hasil[i]); });
        } catch (e) { grup.forEach(function (g) { g.gagal(e); }); }
    }

    async function periksa(item) {
        var s = { url: item.url, state: 'cek', alasan: '', lambat: false, durUkur: 0, waktu: Date.now() };
        STATUS[item.kunci] = s;
        var alasan = 'Alamat audio tidak sah (cek link atau ID file-nya).', serverOk = true;
        if (item.url) {
            try { alasan = await window.cekDiServer(item.url); }
            catch (e) { serverOk = false; alasan = 'Pengecekan gagal: ' + e.message; }
        }
        if (STATUS[item.kunci] !== s) return;
        s.waktu = Date.now();
        s.state = alasan ? 'gagal' : 'ok';
        s.alasan = alasan;
        if (serverOk && window.luviaTandaiRusak) window.luviaTandaiRusak(item, s.state === 'gagal');
        ubahTampilan();
    }

    function masukAntrean(it) {
        STATUS[it.kunci] = { url: it.url, state: 'cek', alasan: '', lambat: false, durUkur: 0, waktu: Date.now() };
        if (!antrean.some(function (x) { return x === it.kunci; })) antrean.push(it.kunci);
        jalankan();
        ubahTampilan();
    }
    function jalankan() {
        while (jalan < PARALEL && antrean.length) {
            (function (kunci) {
                jalan++;
                var it = cariItem(kunci);
                var p = it ? periksa(it) : Promise.resolve();
                p.catch(function () {}).then(function () { jalan--; jalankan(); });
            })(antrean.shift());
        }
    }
    function ulang(it) { masukAntrean(it); }

    function bolehPeriksa() {
        var tab = $('tab-radio');
        return navigator.onLine !== false && document.visibilityState === 'visible' && !!tab && tab.offsetParent !== null;
    }
    function sinkron() {
        if (!bolehPeriksa()) { ubahTampilan(); return; }
        var now = Date.now(), ada = {};
        semuaItem().forEach(function (it) {
            ada[it.kunci] = true;
            var s = STATUS[it.kunci];
            var sedang = s && s.state === 'cek' && s.url === it.url;
            var perlu = !s || s.url !== it.url ||
                (s.state === 'ok' && now - s.waktu > ULANG_AKTIF_MS) ||
                (s.state === 'gagal' && now - s.waktu > ULANG_GAGAL_MS);
            if (perlu && !sedang) masukAntrean(it);
        });
        Object.keys(STATUS).forEach(function (k) { if (!ada[k]) delete STATUS[k]; });
        ubahTampilan();
    }

    // ---------- TAMPILAN STATUS ----------
    function infoStatus(it) {
        var s = STATUS[it.kunci];
        if (!s || s.state === 'cek') return { k: 'cek', t: '⏳ Memeriksa...' };
        if (s.state === 'gagal') return { k: 'gagal', t: '❌ Tidak aktif', a: s.alasan, waktu: s.waktu };
        if (!(it.dur > 0)) return { k: 'peringatan', t: '⚠️ Bisa diputar, tetapi durasinya belum tersimpan (belum ikut siaran)', waktu: s.waktu };
        if (s.lambat) return { k: 'lambat', t: '🟡 Aktif, tapi lambat dimuat', waktu: s.waktu };
        return { k: 'ok', t: '🟢 Aktif, lancar diputar di radio', waktu: s.waktu };
    }
    function isiChip(c, it) {
        var i = infoStatus(it);
        c.className = 'stn-chip stn-' + i.k;
        c.textContent = '';
        var a = el('span', '', i.t); c.appendChild(a);
        if (i.waktu) c.appendChild(el('span', 'stn-waktu', 'dicek ' + jam(i.waktu)));
        if (i.a) c.appendChild(el('div', 'stn-alasan', i.a));
        var kartu = c.closest ? c.closest('.list-item') : null;
        if (kartu) kartu.classList.toggle('stn-kartu-gagal', i.k === 'gagal');
    }
    function buatChip(it) { var c = el('div'); c.setAttribute('data-stn-kunci', it.kunci); isiChip(c, it); return c; }

    var timerUbah = null;
    function ubahTampilan() {
        clearTimeout(timerUbah);
        timerUbah = setTimeout(function () { try { segarkanSemua(); } catch (e) { console.error(e); } }, 120);
    }
    function segarkanSemua() {
        var peta = petaItem();
        var chips = document.querySelectorAll('[data-stn-kunci]');
        for (var i = 0; i < chips.length; i++) {
            var it = peta[chips[i].getAttribute('data-stn-kunci')];
            if (it) isiChip(chips[i], it);
        }
        gambarPanel(peta);
    }

    // ---------- KOLOM TUGAS ----------
    var ttdPanel = '';
    function labelItem(it) { return it.jenis === 'lagu' ? '🎵 ' + it.nama + (it.artis ? ' — ' + it.artis : '') : '🔔 Jeda: ' + it.nama; }
    function labelSumber(it) {
        if (it.src === 'drive') return '☁️ Google Drive';
        if (it.src === 'kv') return '🟧 Cloudflare';
        return '🔗 Link langsung' + (it.sumber ? ' (' + it.sumber + ')' : '');
    }
    function refItem(it) { return it.jenis === 'lagu' ? window.drvRef(it.id) : window.jedaRef('daftar/' + it.id); }

    function gambarPanel(peta) {
        var p = $('stn-tugas');
        if (!p) {
            var j = $('drv-sedang'); if (!j) return;
            p = el('div'); p.id = 'stn-tugas';
            j.parentNode.insertBefore(p, j.nextSibling);
        }
        var items = Object.keys(peta).map(function (k) { return peta[k]; });
        var n = { ok: 0, gagal: 0, cek: 0 }, masalah = [];
        items.forEach(function (it) {
            var s = STATUS[it.kunci];
            if (!s || s.state === 'cek') { n.cek++; return; }
            if (s.state === 'gagal') { n.gagal++; masalah.push(it); return; }
            n.ok++;
            if (!(it.dur > 0)) masalah.push(it);
        });
        var ttd = [n.ok, n.gagal, n.cek].join(',') + '#' + masalah.map(function (it) {
            var s = STATUS[it.kunci];
            return [it.kunci, it.nama, it.artis, it.pakai, it.url, s.alasan, it.dur > 0].join('|');
        }).join('~');
        if (ttd === ttdPanel && p.firstChild) return;
        ttdPanel = ttd;

        p.textContent = '';
        p.appendChild(el('h4', '', '🛠️ Kolom Tugas: perlu diperbaiki (' + masalah.length + ')'));
        var rekap = el('div', 'stn-rekap');
        rekap.textContent = 'Status realtime semua lagu & audio jeda: 🟢 ' + n.ok + ' aktif • ❌ ' + n.gagal + ' tidak aktif • ⏳ ' + n.cek + ' sedang diperiksa. ' +
            'Dicek ulang otomatis (yang bermasalah tiap ' + Math.round(ULANG_GAGAL_MS / 60000) + ' menit, yang aktif tiap ' + Math.round(ULANG_AKTIF_MS / 60000) + ' menit) selama tab Station terbuka.';
        p.appendChild(rekap);
        var bAll = window.tombolJeda('🔄 Cek ulang semua sekarang', 'Periksa ulang semua lagu dan audio jeda', 'btn-edit', function () {
            antrean.length = 0; STATUS = {};
            semuaItem().forEach(masukAntrean);
        });
        p.appendChild(bAll);
         p.appendChild(window.tombolJeda(MODE === 'hp' ? '📱 Mode: Kuota HP (ketuk untuk ganti)' : '☁️ Mode: Server (ketuk untuk ganti)', 'Ganti cara mengecek lagu', 'btn-edit', function () {
            var baru = MODE === 'hp' ? 'server' : 'hp';
            if (baru === 'hp' && !confirm('Mode Kuota HP bisa menyedot banyak kuota. Lanjutkan?')) return;
            try { localStorage.setItem('luvia_mode_cek', baru); } catch (e) { alert('Browser tidak bisa menyimpan pilihan mode.'); return; }
            location.reload();
        }));

        if (!masalah.length) {
            var ok = el('div', '', n.cek ? 'Masih memeriksa, tunggu sebentar...' : '🎉 Semua lagu dan audio jeda aktif. Tidak ada tugas.');
            ok.style.cssText = 'font-size:13px;color:#b8ffa0;margin-top:10px;';
            p.appendChild(ok);
            return;
        }
        masalah.forEach(function (it) {
            var s = STATUS[it.kunci];
            var baris = el('div', 'stn-baris');
            baris.appendChild(el('div', 'stn-judul', labelItem(it) + (it.pakai ? '' : '  (tidak diputar)')));
            baris.appendChild(el('div', 'stn-sumber', labelSumber(it)));
            baris.appendChild(el('div', 'stn-alasan', s.state === 'gagal' ? s.alasan : 'Bisa diputar, tetapi durasinya belum tersimpan sehingga belum ikut siaran.'));
            var aksi = el('div', 'stn-aksi');
            var B = window.tombolJeda;
            aksi.appendChild(B('▶ Pratinjau', 'Putar pratinjau', 'btn-edit', function () { var x = cariItem(it.kunci); if (x) pratinjau(x); }));
            aksi.appendChild(B('✏️ Edit', 'Ubah nama / link', 'btn-edit', function () { var x = cariItem(it.kunci); if (x) bukaEdit(x); }));
            aksi.appendChild(B('🔄 Cek ulang', 'Periksa lagi item ini', 'btn-edit', function () { var x = cariItem(it.kunci); if (x) ulang(x); }));
            if (s.state === 'ok' && s.durUkur > 0) {
                aksi.appendChild(B('💾 Simpan durasi (' + menit(s.durUkur) + ')', 'Simpan durasi yang terbaca', 'btn-edit', function () {
                    refItem(it).update({ dur: s.durUkur }).catch(function (e) { alert('Gagal menyimpan: ' + e.message); });
                }));
            }
            if (s.state === 'gagal' && it.pakai) {
                aksi.appendChild(B('⏸️ Keluarkan dari daftar putar', 'Jangan putar dulu (file tidak dihapus)', 'btn-edit', function () {
                    refItem(it).update({ pakai: false }).catch(function (e) { alert('Gagal menyimpan: ' + e.message); });
                }));
            }
            baris.appendChild(aksi);
            p.appendChild(baris);
        });
    }

    // ---------- PEMUTAR PRATINJAU (gaya radio.html) ----------
    var pemutar = null, audioP = null, kunciP = '';
    var IKON_PUTAR = '<svg viewBox="0 0 24 24"><path d="M8 5.6c0-.9 1-1.5 1.8-1l9.4 6.4c.7.5.7 1.5 0 2L9.8 19.4c-.8.5-1.8-.1-1.8-1z"/></svg>';
    var IKON_JEDA = '<svg viewBox="0 0 24 24"><rect x="6" y="5" width="4" height="14" rx="1.3"/><rect x="14" y="5" width="4" height="14" rx="1.3"/></svg>';

    function bangunPemutar() {
        if (pemutar) return;
        pemutar = el('div'); pemutar.id = 'stn-pemutar'; pemutar.hidden = true;
        pemutar.innerHTML =
            '<audio id="stn-audio" preload="none"></audio>' +
            '<button type="button" id="stn-p-main" aria-label="Putar atau jeda"></button>' +
            '<div class="stn-p-info"><small id="stn-p-ket">PRATINJAU</small><strong id="stn-p-judul">-</strong></div>' +
            '<input type="range" id="stn-p-seek" min="0" max="1000" value="0" aria-label="Posisi lagu">' +
            '<span id="stn-p-waktu">0:00 / 0:00</span>' +
            '<input type="range" id="stn-p-vol" min="0" max="100" value="50" aria-label="Volume">' +
            '<button type="button" id="stn-p-tutup" aria-label="Tutup pratinjau">✕</button>';
        document.body.appendChild(pemutar);
        audioP = $('stn-audio');
        var main = $('stn-p-main'), seek = $('stn-p-seek'), vol = $('stn-p-vol'), waktu = $('stn-p-waktu'), ket = $('stn-p-ket');
        var geser = false;
        function ikon() { main.innerHTML = audioP.paused ? IKON_PUTAR : IKON_JEDA; }
        function tampilWaktu() {
            var d = isFinite(audioP.duration) ? audioP.duration : 0;
            waktu.textContent = menit(audioP.currentTime || 0) + ' / ' + menit(d);
            if (!geser) seek.value = d ? Math.round(audioP.currentTime / d * 1000) : 0;
        }
        ikon();
        main.onclick = function () { if (audioP.paused) { var p = audioP.play(); if (p && p.catch) p.catch(function () {}); } else audioP.pause(); };
        $('stn-p-tutup').onclick = function () {
            audioP.pause(); audioP.removeAttribute('src'); audioP.load(); kunciP = '';
            pemutar.hidden = true; document.documentElement.classList.remove('stn-p-buka');
        };
        seek.oninput = function () { geser = true; };
        seek.onchange = function () {
            geser = false;
            if (isFinite(audioP.duration)) audioP.currentTime = seek.value / 1000 * audioP.duration;
        };
        // Volume memakai kunci yang sama dengan radio.html, jadi ikut tersimpan
        try { var v = localStorage.getItem('luvia_radio_vol'); if (v !== null && v >= 0 && v <= 100) vol.value = v; } catch (e) {}
        audioP.volume = vol.value / 100;
        vol.oninput = function () { audioP.volume = vol.value / 100; try { localStorage.setItem('luvia_radio_vol', vol.value); } catch (e) {} };
        audioP.addEventListener('play', ikon); audioP.addEventListener('pause', ikon);
        audioP.addEventListener('timeupdate', tampilWaktu); audioP.addEventListener('loadedmetadata', tampilWaktu);
        audioP.addEventListener('waiting', function () { ket.textContent = 'MEMUAT...'; });
        audioP.addEventListener('playing', function () { ket.textContent = 'PRATINJAU'; });
        audioP.addEventListener('ended', function () { ket.textContent = 'SELESAI'; ikon(); });
        audioP.addEventListener('error', function () {
            if (!audioP.getAttribute('src')) return;
            ket.textContent = 'GAGAL DIMUAT (lihat Kolom Tugas)';
            var it = cariItem(kunciP);
            if (it && !(STATUS[it.kunci] && STATUS[it.kunci].state === 'cek')) ulang(it);
        });
    }
    function pratinjau(it) {
        bangunPemutar();
        pemutar.hidden = false; document.documentElement.classList.add('stn-p-buka');
        $('stn-p-judul').textContent = labelItem(it);
        if (!it.url) { $('stn-p-ket').textContent = 'ALAMAT AUDIO TIDAK SAH'; return; }
        if (kunciP === it.kunci && audioP.getAttribute('src')) {
            if (audioP.paused) { var q = audioP.play(); if (q && q.catch) q.catch(function () {}); } else audioP.pause();
            return;
        }
        kunciP = it.kunci;
        $('stn-p-ket').textContent = 'MEMUAT...';
        audioP.src = it.url;
        var p = audioP.play();
        if (p && p.catch) p.catch(function (e) { if (e && e.name === 'NotAllowedError') $('stn-p-ket').textContent = 'TEKAN TOMBOL PUTAR'; });
    }

    // ---------- EDIT ----------
    function bukaEdit(it) {
        if ($('stn-edit-lapis')) return;
        var lagu = it.jenis === 'lagu';
        var linkBisa = lagu ? it.src === 'link' : it.src !== 'drive';
        var lapis = el('div'); lapis.id = 'stn-edit-lapis';
        var kotak = el('div', 'stn-kotak'); lapis.appendChild(kotak);
        kotak.appendChild(el('h3', '', lagu ? '✏️ Ubah lagu' : '✏️ Ubah audio jeda'));

        function grup(label, tipe, nilai, maks) {
            var g = el('div', 'admin-form-group');
            g.appendChild(el('label', '', label));
            var i = document.createElement('input'); i.type = tipe; i.value = nilai || ''; if (maks) i.maxLength = maks; i.autocomplete = 'off';
            g.appendChild(i); kotak.appendChild(g);
            return i;
        }
        var inJudul = grup(lagu ? 'Judul lagu' : 'Nama audio', 'text', lagu ? (it.nama === 'Tanpa judul' ? '' : it.nama) : it.nama, lagu ? 120 : 80);
        var inArtis = lagu ? grup('Artis', 'text', it.artis, 120) : null;
        var inLink = null;
        if (linkBisa) {
            inLink = grup('Link audio (https://...)', 'url', it.raw, 0);
            kotak.appendChild(el('div', 'stn-petunjuk', 'Bila link diganti, durasi lagu otomatis diukur ulang dari link yang baru. Link baru harus bisa dibaca sebagai audio.'));
        } else {
            kotak.appendChild(el('div', 'stn-petunjuk', 'File ini tersimpan di ' + (it.src === 'kv' ? 'Cloudflare' : 'Google Drive') + ', jadi yang bisa diubah hanya namanya.'));
        }
        var pesan = el('div'); pesan.style.cssText = 'font-size:13px;margin:8px 0;min-height:18px;overflow-wrap:anywhere;';
        kotak.appendChild(pesan);
        var baris = el('div'); baris.style.cssText = 'display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;';
        var bBatal = window.tombolJeda('Batal', 'Tutup tanpa menyimpan', 'btn-edit', tutup);
        var bSimpan = window.tombolJeda('💾 Simpan', 'Simpan perubahan', 'btn-submit-comment', simpan);
        baris.append(bBatal, bSimpan); kotak.appendChild(baris);
        document.body.appendChild(lapis);
        inJudul.focus();

        function tulis(t, warna) { pesan.textContent = t; pesan.style.color = warna || '#bbb'; }
        function tutup() { document.removeEventListener('keydown', esc); lapis.remove(); }
        function esc(e) { if (e.key === 'Escape') tutup(); }
        document.addEventListener('keydown', esc);

        async function simpan() {
            var judul = inJudul.value.trim();
            if (!judul) return tulis(lagu ? 'Judul tidak boleh kosong.' : 'Nama tidak boleh kosong.', '#ff6b6b');
            var ubah = {};
            if (lagu) { ubah.title = judul.slice(0, 120); ubah.artist = (inArtis.value.trim() || 'Tidak diketahui').slice(0, 120); }
            else ubah.nama = judul.slice(0, 80);
            bSimpan.disabled = true; bBatal.disabled = true;
            try {
                if (inLink) {
                    var baru = inLink.value.trim();
                    if (baru !== it.raw) {
                        if (!RE_HTTPS.test(baru)) throw new Error('Link harus diawali https:// dan tanpa spasi.');
                        tulis('Memeriksa link baru...');
                        ubah.dur = await window.ukurDurasi(baru);
                        ubah.url = baru;
                        if (lagu) { var host = ''; try { host = new URL(baru).hostname; } catch (e) {} ubah.sumber = host; }
                    }
                }
                tulis('Menyimpan...');
                await refItem(it).update(ubah);
                delete STATUS[it.kunci];
                tutup();
                sinkron();
            } catch (err) {
                tulis('Gagal: ' + err.message, '#ff6b6b');
                bSimpan.disabled = false; bBatal.disabled = false;
            }
        }
    }
    // Tombol ✏️ lama (kotak isian bawaan browser) diganti dengan jendela edit di atas
    window.drvSunting = function (t) { var it = cariItem('m:' + t.id); if (it) bukaEdit(it); };

    // ---------- PASANG KE DAFTAR LAGU & DAFTAR JEDA ----------
    function hiasLagu() {
        var w = $('drv-lagu'); if (!w) return;
        var peta = petaItem();
        var kartu = Array.prototype.filter.call(w.children, function (c) { return c.hasAttribute && c.hasAttribute('data-cari'); });
        window.drvDaftar().forEach(function (t, i) {
            var k = kartu[i], it = peta['m:' + t.id];
            if (!k || !it || k.querySelector('.stn-chip')) return;
            var aksi = k.lastElementChild;
            k.insertBefore(buatChip(it), aksi);
            aksi.insertBefore(window.tombolJeda('▶ Pratinjau', 'Putar pratinjau di pemutar bergaya radio', 'btn-edit', function () { var x = cariItem('m:' + t.id); if (x) pratinjau(x); }), aksi.firstChild);
        });
    }
    function hiasJeda() {
        var w = $('jeda-list'); if (!w) return;
        var peta = petaItem();
        window.daftarJeda().forEach(function (j, i) {
            var k = w.children[i], it = peta['j:' + j.id];
            if (!k || !it || !k.classList.contains('jeda-item') || k.querySelector('.stn-chip')) return;
            var a = k.querySelector('audio'); if (a) { a.pause(); a.style.display = 'none'; }   // diganti pemutar pratinjau
            var baris = k.lastElementChild;
            k.insertBefore(buatChip(it), baris);
            baris.insertBefore(window.tombolJeda('✏️ Edit', 'Ubah nama / link', 'btn-edit', function () { var x = cariItem('j:' + j.id); if (x) bukaEdit(x); }), baris.firstChild);
            baris.insertBefore(window.tombolJeda('▶ Pratinjau', 'Putar pratinjau di pemutar bergaya radio', 'btn-edit', function () { var x = cariItem('j:' + j.id); if (x) pratinjau(x); }), baris.firstChild);
        });
    }

    var gambarDrvAsli = window.gambarDrv;
    window.gambarDrv = function () {
        var r = gambarDrvAsli.apply(this, arguments);
        try { hiasLagu(); } catch (e) { console.error(e); }
        sinkron();
        return r;
    };
    var gambarJedaAsli = window.gambarJeda;
    window.gambarJeda = function () {
        var r = gambarJedaAsli.apply(this, arguments);
        try { hiasJeda(); } catch (e) { console.error(e); }
        sinkron();
        return r;
    };

    // Pemicu tambahan: waktu berkala, kembali online, pindah tab, buka tab Station
    setInterval(sinkron, 20000);
    window.addEventListener('online', sinkron);
    document.addEventListener('visibilitychange', sinkron);
    document.addEventListener('click', function (e) {
        if (e.target.closest && e.target.closest('.tab-btn')) setTimeout(sinkron, 700);
    });

    // Bila daftar sudah sempat tergambar sebelum file ini dimuat, gambar ulang sekali
    try { if (typeof drvLagu !== 'undefined' && drvLagu) window.gambarDrv(); } catch (e) {}
    try { if (typeof jedaSiap !== 'undefined' && jedaSiap) window.gambarJeda(); } catch (e) {}
})();
