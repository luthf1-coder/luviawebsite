// ============================================================
// SKELETON LOADING PER HALAMAN (dipasang di <head> semua halaman)
// - Kerangka digambar mengikuti tata letak ASLI tiap halaman
//   (posisi & ukuran diambil dari elemen halaman itu sendiri).
// - Isi halaman, pop-up, dan pesan sistem DISEMBUNYIKAN sampai
//   data dari database selesai dimuat.
// - Setelah selesai: animasi khas tiap halaman baru dimainkan.
// ============================================================
(function () {
    'use strict';
    var BATAS_MAKS = 8500;                       // paling lama menunggu (ms)
    var akar = document.documentElement;
    var halaman = (location.pathname.split('/').pop() || '').replace(/\.html$/i, '') || 'index';
    var mulaiWaktu = Date.now();
    var antrean = [];

    // ---------- GERBANG UNTUK POP-UP / PESAN SISTEM ----------
    // window.luviaSiap(fungsi) -> fungsi dijalankan SETELAH skeleton selesai
    window.LUVIA_SIAP = false;
    window.luviaSiap = function (fn) {
        if (window.LUVIA_SIAP) { try { fn(); } catch (e) {} }
        else antrean.push(fn);
    };

    // ---------- GAYA SKELETON ----------
    var gaya = document.createElement('style');
    gaya.textContent =
        'html.sk-muat body{opacity:0!important;pointer-events:none}' +
        // semua animasi halaman DITAHAN dulu, baru jalan saat skeleton hilang
        'html.sk-muat body *,html.sk-muat body *::before,html.sk-muat body *::after{animation-play-state:paused!important}' +
        '#sk-lapis{position:fixed;inset:0;z-index:2147483646;overflow:hidden;background:#0a0910}' +
        '#sk-lapis .sk-b{position:absolute;background:#1c1930;border-radius:6px}' +
        '#sk-lapis .sk-p{position:absolute;background:#12101d;border:1px solid rgba(255,255,255,.05);box-sizing:border-box}' +
        '#sk-lapis .sk-n{position:absolute;left:0;top:0;background:#0f0d19;border-bottom:1px solid rgba(255,255,255,.06)}' +
        '#sk-lapis .sk-f{-webkit-mask-image:linear-gradient(#000 45%,transparent);mask-image:linear-gradient(#000 45%,transparent)}' +
        '#sk-lapis::after{content:"";position:fixed;top:0;bottom:0;left:0;width:45%;pointer-events:none;' +
        'background:linear-gradient(90deg,transparent,rgba(255,255,255,.07),transparent);animation:sk-kilau 1.3s linear infinite;transform:translateX(-100%)}' +
        '@keyframes sk-kilau{to{transform:translateX(330%)}}' +
        '@media(prefers-reduced-motion:reduce){#sk-lapis::after{display:none}}';
    (document.head || akar).appendChild(gaya);

    var lapis = document.createElement('div');
    lapis.id = 'sk-lapis';
    lapis.setAttribute('aria-hidden', 'true');
    akar.appendChild(lapis);
    akar.classList.add('sk-muat');

    var selesai = false, pengamat = null, tenang = null;
    var batas = setTimeout(buka, BATAS_MAKS);

    function buka() {
        if (selesai) return;
        selesai = true;
        clearTimeout(batas); clearTimeout(tenang);
        if (pengamat) pengamat.disconnect();
        akar.classList.remove('sk-muat');
        lapis.remove();
        gaya.remove();
        window.LUVIA_SIAP = true;
        var daftar = antrean.splice(0);
        for (var i = 0; i < daftar.length; i++) { try { daftar[i](); } catch (e) {} }
        try { window.dispatchEvent(new Event('luviasiap')); } catch (e) {}
    }

    // =========================================================
    // BAGIAN 1: MENGGAMBAR KERANGKA SESUAI TATA LETAK HALAMAN
    // =========================================================
    var LAYAR_T = 700, LAYAR_L = 1000, frag = null;

    function tambah(kelas, x, y, w, h, r) {
        if (!(w > 1 && h >= 1)) return null;
        if (y > LAYAR_T + 20 || y + h < -20) return null;      // di luar layar tidak digambar
        var d = document.createElement('div');
        d.className = kelas;
        var s = d.style;
        s.left = Math.round(x) + 'px'; s.top = Math.round(y) + 'px';
        s.width = Math.round(w) + 'px'; s.height = Math.round(h) + 'px';
        if (r != null) s.borderRadius = (typeof r === 'number') ? r + 'px' : r;
        frag.appendChild(d);
        return d;
    }
    function ukur(sel) {
        var el = document.querySelector(sel);
        if (!el) return null;
        var r = el.getBoundingClientRect();
        return (r.width > 1 && r.height >= 1) ? r : null;
    }
    function radiusEl(el, cadangan) {
        var v = '';
        try { v = getComputedStyle(el).borderTopLeftRadius || ''; } catch (e) {}
        if (v.indexOf('%') > -1) return v;
        var n = parseFloat(v);
        return isNaN(n) ? cadangan : n;
    }
    function tinggiHuruf(el) {
        var fs = 14, lh = NaN;
        try { var cs = getComputedStyle(el); fs = parseFloat(cs.fontSize) || 14; lh = parseFloat(cs.lineHeight); } catch (e) {}
        if (isNaN(lh)) lh = fs * 1.45;
        return { fs: fs, lh: lh, h: Math.max(8, Math.round(fs * 0.78)) };
    }

    var S = {
        // kotak sesuai ukuran elemen asli. opsi: r (radius), rasio (tinggi/lebar kalau elemen masih kosong), panel, fade
        blok: function (sel, o) {
            o = o || {};
            var daftar = document.querySelectorAll(sel);
            for (var i = 0; i < daftar.length && i < 12; i++) {
                var r = daftar[i].getBoundingClientRect();
                var h = r.height;
                if (h < 8 && o.rasio) h = r.width * o.rasio;
                if (!(r.width > 1 && h >= 1)) continue;
                var rad = (o.r != null) ? o.r : radiusEl(daftar[i], 8);
                tambah((o.panel ? 'sk-p' : 'sk-b') + (o.fade ? ' sk-f' : ''), r.left, r.top, r.width, h, rad);
            }
        },
        // garis teks mengikuti baris asli dari teks yang SUDAH ada di halaman
        teks: function (sel, o) {
            o = o || {};
            var daftar = document.querySelectorAll(sel);
            for (var i = 0; i < daftar.length && i < 12; i++) {
                var el = daftar[i];
                var rg = document.createRange();
                rg.selectNodeContents(el);
                var rects = rg.getClientRects();
                var th = tinggiHuruf(el);
                var baris = [];
                for (var k = 0; k < rects.length; k++) {
                    var r = rects[k];
                    if (r.width < 2 || r.height < 2) continue;
                    var last = baris[baris.length - 1];
                    if (last && Math.abs(r.top - last.top) < r.height * 0.5) {
                        last.left = Math.min(last.left, r.left); last.right = Math.max(last.right, r.right);
                    } else baris.push({ left: r.left, right: r.right, top: r.top, height: r.height });
                }
                if (o.maks) baris = baris.slice(0, o.maks);
                for (var b = 0; b < baris.length; b++) {
                    tambah('sk-b', baris[b].left, baris[b].top + (baris[b].height - th.h) / 2, baris[b].right - baris[b].left, th.h, 4);
                }
            }
        },
        // garis teks BUATAN (untuk teks yang isinya baru datang dari database)
        // n = jumlah baris, frac = lebar relatif terhadap elemen
        baris: function (sel, n, frac) {
            var el = document.querySelector(sel);
            if (!el) return;
            var r = el.getBoundingClientRect();
            if (r.width < 2) return;
            var th = tinggiHuruf(el);
            for (var i = 0; i < n; i++) {
                var w = r.width * frac * ((i === n - 1 && n > 1) ? 0.65 : 1);
                tambah('sk-b', r.left, r.top + i * th.lh + (th.lh - th.h) / 2, w, th.h, 4);
            }
        },
        panel: function (x, y, w, h) { tambah('sk-p', x, y, w, h, 16); },

        // navigasi atas (selalu sama di semua halaman, diambil dari navbar asli)
        nav: function () {
            var nb = document.getElementById('navbar-container');
            var h = nb ? nb.getBoundingClientRect().height : 0;
            if (!(h > 40)) h = 74;
            tambah('sk-n', 0, 0, LAYAR_L, h, 0);
            var hb = ukur('.hamburger-menu');
            if (hb) tambah('sk-b', hb.left + hb.width * 0.2, hb.top + hb.height * 0.25, hb.width * 0.6, hb.height * 0.5, 6);
            else tambah('sk-b', 16, h / 2 - 10, 24, 20, 6);
            var lg = ukur('#navbar-container img');
            tambah('sk-b', lg ? lg.left : (hb ? hb.right + 12 : 60), h / 2 - 14, (lg && lg.width > 10) ? lg.width : 110, 28, 6);
            var his = document.querySelectorAll('.btn-nav-history');
            for (var i = 0; i < his.length; i++) {
                var r = his[i].getBoundingClientRect();
                if (r.width > 1) tambah('sk-b', r.left + 4, r.top + 4, r.width - 8, r.height - 8, '50%');
            }
            var se = ukur('.nav-search');
            if (se) tambah('sk-b', se.left, se.top, se.width, se.height, 999);
            else { var sw = Math.min(420, LAYAR_L * 0.4); tambah('sk-b', (LAYAR_L - sw) / 2, h / 2 - 18, sw, 36, 999); }
        },

        // hero / header slider halaman utama
        hero: function () {
            var r = ukur('#hero-carousel');
            if (!r) return;
            tambah('sk-b', r.left, r.top, r.width, r.height, 0);
            var pad = Math.min(80, Math.max(16, r.width * 0.04));
            var yTombol = r.bottom - 28 - 36;
            tambah('sk-p', r.left + pad, yTombol, 108, 36, 18);
            tambah('sk-p', r.left + pad + 120, yTombol, 96, 36, 18);
            var yMeta = yTombol - 14 - 12;
            tambah('sk-p', r.left + pad, yMeta, Math.min(230, r.width * 0.5), 12, 4);
            var th = Math.max(20, Math.min(52, LAYAR_L * 0.026));
            var yJudul = yMeta - 10 - th;
            tambah('sk-p', r.left + pad, yJudul, Math.min(r.width * 0.6, 640), th, 6);
            tambah('sk-p', r.left + pad, yJudul - 10 - 10, 90, 10, 4);
            for (var i = 0; i < 6; i++) tambah('sk-p', r.left + r.width / 2 - 36 + i * 14, r.bottom - 16, 8, 8, '50%');
        },

        // banner + tanda pengenal kanal (videos / posts / search)
        kanal: function () {
            S.blok('.hero-banner-bg', { fade: true, rasio: 0.3, r: 0 });
            S.blok('.kanal-logo', { r: '50%', rasio: 1 });
            S.teks('.kanal-nama', { maks: 1 });
            S.teks('.kanal-stat', { maks: 1 });
            S.teks('.kanal-desk', { maks: 2 });
            S.blok('.kanal-garis', { r: 1 });
        },

        // kolom kartu (video / postingan) mengikuti jumlah kolom ASLI di layar
        grid: function (sel, tipe, o) {
            o = o || {};
            var el = document.querySelector(sel);
            if (!el) return;
            var r = el.getBoundingClientRect();
            if (r.width < 2) return;
            var cs = getComputedStyle(el);
            var kol = (cs.gridTemplateColumns || '').split(' ').map(parseFloat).filter(function (n) { return n > 0; });
            var gx = parseFloat(cs.columnGap); if (isNaN(gx)) gx = 16;
            var gy = parseFloat(cs.rowGap); if (isNaN(gy)) gy = gx;
            var x0 = r.left + (parseFloat(cs.paddingLeft) || 0);
            if (!kol.length) {
                var lebar = r.width - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0);
                var n = Math.max(1, Math.floor((lebar + gx) / (260 + gx)));
                var w0 = (lebar - gx * (n - 1)) / n;
                for (var q = 0; q < n; q++) kol.push(w0);
            }
            var rasio = o.rasio || (tipe === 'post' ? 1 : 9 / 16);
            var y = r.top;
            for (var b = 0; b < 8 && y < LAYAR_T; b++) {
                var x = x0, tb = 0;
                for (var k = 0; k < kol.length; k++) {
                    var w = kol[k], th = w * rasio;
                    tambah('sk-b', x, y, w, th, tipe === 'post' ? 4 : 10);
                    if (tipe === 'video') {
                        tambah('sk-b', x, y + th + 10, w * 0.92, 13, 4);
                        tambah('sk-b', x, y + th + 31, w * 0.55, 10, 4);
                    }
                    tb = th + (tipe === 'video' ? 58 : 0);
                    x += w + gx;
                }
                y += tb + gy;
            }
        },

        // deretan kartu menyamping (slider halaman utama)
        slider: function (sel) {
            var el = document.querySelector(sel);
            if (!el) return;
            var r = el.getBoundingClientRect();
            if (r.width < 2) return;
            var kartu = document.querySelector('.slider-card');
            var kr = kartu ? kartu.getBoundingClientRect() : null;
            var w = (kr && kr.width > 20) ? kr.width : 200;
            var cs = getComputedStyle(el);
            var gap = parseFloat(cs.columnGap); if (isNaN(gap)) gap = 12;
            var th = w * 9 / 16;
            for (var x = r.left, n = 0; x < LAYAR_L && n < 12; x += w + gap, n++) {
                tambah('sk-b', x, r.top, w, th, 10);
                tambah('sk-b', x, r.top + th + 10, w * 0.9, 13, 4);
                tambah('sk-b', x, r.top + th + 31, w * 0.55, 10, 4);
            }
        },

        // kartu "Program TV" (2 kolom) di halaman utama
        program: function (sel) {
            var r = ukur(sel);
            if (!r) return;
            var cs = getComputedStyle(document.querySelector(sel));
            var gap = parseFloat(cs.columnGap); if (isNaN(gap)) gap = 14;
            var w = (r.width - gap) / 2;
            for (var b = 0; b < 3; b++) {
                var y = r.top + b * (112 + gap);
                for (var k = 0; k < 2; k++) {
                    var x = r.left + k * (w + gap);
                    tambah('sk-p', x, y, w, 112, 16);
                    tambah('sk-b', x + 25, y + 26, w * 0.5, 16, 4);
                    tambah('sk-b', x + 25, y + 60, w * 0.75, 11, 4);
                }
            }
        },

        // daftar video kecil di samping (watch / livestream / radio)
        sisi: function (sel, n) {
            var el = document.querySelector(sel);
            if (!el) return;
            var r = el.getBoundingClientRect();
            if (r.width < 2) return;
            var tb = el.querySelector('.thumb-box');
            var tr = tb ? tb.getBoundingClientRect() : null;
            var tw = (tr && tr.width > 40) ? tr.width : (r.width < 380 ? 124 : (r.width < 480 ? 140 : 168));
            var th = tw * 9 / 16;
            for (var i = 0; i < n; i++) {
                var y = r.top + i * (th + 12);
                tambah('sk-b', r.left, y, tw, th, 10);
                var tx = r.left + tw + 10, lw = r.width - tw - 10;
                tambah('sk-b', tx, y + 4, lw * 0.9, 12, 4);
                tambah('sk-b', tx, y + 24, lw * 0.7, 12, 4);
                tambah('sk-b', tx, y + 44, lw * 0.45, 10, 4);
            }
        },

        // daftar hasil pencarian (gambar kiri, teks kanan)
        hasil: function (yAwal, x, lebar, n) {
            var tw = (window.innerWidth <= 768) ? lebar * 0.42 : Math.min(272, lebar * 0.4);
            var th = tw * 9 / 16;
            for (var i = 0; i < n; i++) {
                var y = yAwal + i * (th + 18);
                tambah('sk-b', x, y, tw, th, 10);
                var tx = x + tw + 16, lw = lebar - tw - 16;
                tambah('sk-b', tx, y + 4, lw * 0.85, 14, 4);
                tambah('sk-b', tx, y + 28, lw * 0.6, 11, 4);
                tambah('sk-b', tx, y + 48, lw * 0.4, 11, 4);
            }
        },

        // cadangan untuk halaman tanpa resep (mis. admin): gambar semua teks & gambar yang tampak
        otomatis: function () {
            var daftar = document.querySelectorAll('h1,h2,h3,p,img,button,input,textarea');
            var n = 0;
            for (var i = 0; i < daftar.length && n < 60; i++) {
                var el = daftar[i];
                if (el.closest('#navbar-container,#sidebar-container,footer,[hidden]')) continue;
                var r = el.getBoundingClientRect();
                if (r.width < 4 || r.height < 4 || r.top > LAYAR_T) continue;
                n++;
                var t = el.tagName;
                if (t === 'IMG' || t === 'BUTTON' || t === 'INPUT' || t === 'TEXTAREA') tambah('sk-b', r.left, r.top, r.width, r.height, radiusEl(el, 8));
                else {
                    var th = tinggiHuruf(el);
                    var rg = document.createRange(); rg.selectNodeContents(el);
                    var rc = rg.getClientRects();
                    for (var k = 0; k < rc.length && k < 4; k++) {
                        if (rc[k].width > 2) tambah('sk-b', rc[k].left, rc[k].top + (rc[k].height - th.h) / 2, rc[k].width, th.h, 4);
                    }
                }
            }
        }
    };

    // =========================================================
    // BAGIAN 2: RESEP KERANGKA UNTUK SETIAP HALAMAN
    // (nama halaman = nama file tanpa .html)
    // =========================================================
    var RESEP = {
        index: function () {
            S.nav();
            S.hero();
            S.teks('.header-recommendation h2');
            S.blok('.btn-more', { r: 999 });
            S.slider('#home-recommendations-slider');
            S.slider('#home-trending-slider');
            S.teks('#projects .container > h2');
            S.program('#dynamic-programs-container');
        },
        videos: function () {
            S.nav(); S.kanal();
            S.blok('.btn-dropdown', { r: 8 });
            S.grid('#all-videos-container', 'video');
        },
        posts: function () {
            S.nav(); S.kanal();
            S.grid('#instagram-grid', 'post');
        },
        search: function () {
            S.nav();
            S.blok('.hero-banner-bg', { fade: true, rasio: 0.3, r: 0 });
            S.teks('#sr-judul', { maks: 1 });
            S.teks('#sr-ringkas', { maks: 1 });
            var hasil = document.getElementById('sr-hasil');
            if (hasil && !hasil.hidden) {
                S.blok('#sx-tab button', { r: 6 });
                var blok = ukur('.sx-blok-video');
                var kep = ukur('.sx-blok-video .sx-kepala');
                if (blok && kep) S.hasil(kep.bottom + 18, blok.left, blok.width, 4);
            } else {
                S.blok('.sr-more', { r: 999 });
            }
        },
        watch: function () {
            S.nav();
            S.blok('.wp-player-card', { rasio: 9 / 16, r: 12 });
            S.baris('#player-title', 1, 0.7);
            S.blok('.wp-chip', { r: 999 });
            S.blok('.wp-actions .wp-btn', { r: 999 });
            S.baris('#desc-text', 3, 0.95);
            S.blok('.wp-autoplay', { panel: true, r: 12 });
            S.sisi('#watch-recommendations-grid', 8);
        },
        livestream: function () {
            S.nav();
            S.blok('.wp-player-card', { rasio: 9 / 16, r: 12 });
            S.teks('#live-player-title', { maks: 1 });
            S.blok('.wp-chip', { r: 999 });
            S.baris('.wp-desc p', 2, 0.95);
            S.sisi('#watch-recommendations-grid', 8);
        },
        radio: function () {
            S.nav();
            S.blok('.wp-player-card', { rasio: 9 / 16, r: 12 });
            S.teks('#rd-judul', { maks: 1 });
            S.blok('.wp-meta .wp-btn', { r: 999 });
            S.baris('#rd-desk', 2, 0.9);
            S.sisi('#watch-recommendations-grid', 8);
        },
        program: function () {
            S.nav();
            S.baris('#tampil-judul', 1, 0.5);
            S.blok('.program-banner', { rasio: 0.35, r: 12 });
            S.teks('.program-description h2', { maks: 1 });
            S.baris('#tampil-desc', 3, 0.95);
            S.grid('#playlist-container', 'video');
        },
        post: function () {
            S.nav();
            var c = ukur('.pp-card');
            if (!c) return;
            var w = c.width, x = c.left, y = c.top;
            S.panel(x, y, w, Math.min(LAYAR_T - y + 20, w + 170));
            tambah('sk-b', x + 14, y + 12, 40, 40, '50%');
            tambah('sk-b', x + 66, y + 16, 130, 12, 4);
            tambah('sk-b', x + 66, y + 36, 70, 10, 4);
            tambah('sk-b', x, y + 64, w, w, 0);
            var ya = y + 64 + w + 14;
            for (var i = 0; i < 3; i++) tambah('sk-b', x + 14 + i * 38, ya, 28, 28, '50%');
            tambah('sk-b', x + w - 42, ya, 28, 28, '50%');
            tambah('sk-b', x + 14, ya + 44, w * 0.8, 12, 4);
            tambah('sk-b', x + 14, ya + 64, w * 0.5, 12, 4);
        },
        about: function () {
            S.nav();
            var c = ukur('.ab-card');
            if (!c) return;
            S.panel(c.left, c.top, c.width, 340);
            tambah('sk-b', c.left + 24, c.top + 26, c.width * 0.4, 20, 4);
            var lb = [1, 0.92, 0.96, 0.88, 0.94, 0.6];
            for (var i = 0; i < lb.length; i++) tambah('sk-b', c.left + 24, c.top + 72 + i * 28, (c.width - 48) * lb[i], 12, 4);
        },
        support: function () {
            S.nav();
            var c = ukur('.chat-container');
            if (!c) return;
            S.panel(c.left, c.top, c.width, c.height);
            S.blok('.chat-header-left img', { r: '50%' });
            S.teks('.chat-title', { maks: 1 });
            S.teks('.chat-status', { maks: 1 });
            var pesan = [[0.55, false], [0.4, true], [0.65, false], [0.3, true]];
            for (var i = 0; i < pesan.length; i++) {
                var bw = c.width * pesan[i][0];
                tambah('sk-b', pesan[i][1] ? c.left + c.width - bw - 16 : c.left + 16, c.top + 84 + i * 62, bw, 44, 14);
            }
            S.blok('#chat-isi', { r: 20 });
            S.blok('#btn-kirim', { r: '50%' });
        },
        umum: function () { S.nav(); S.otomatis(); }
    };

    function bangun() {
        try {
            LAYAR_T = window.innerHeight || 700;
            LAYAR_L = window.innerWidth || 1000;
            frag = document.createDocumentFragment();
            (RESEP[halaman] || RESEP.umum)();
            lapis.appendChild(frag);
        } catch (e) { /* kalau gagal, cukup layar gelap + kilau */ }
    }
    // tunggu navbar & isi awal halaman tercetak, baru ukur
    document.addEventListener('DOMContentLoaded', function () {
        requestAnimationFrame(function () { if (!selesai) bangun(); });
    });

    // =========================================================
    // BAGIAN 3: MENENTUKAN KAPAN DATA DATABASE SUDAH SIAP
    // Tanda "belum siap" = masih ada tulisan Memuat / Loading
    // pada elemen penting halaman. Tanda + = harus sudah ada isinya.
    // =========================================================
    var RE_BELUM = /memuat|loading|memeriksa/i;
    var TUNGGU = {
        index: ['#carousel-inner+', '#home-trending-slider+', '#dynamic-programs-container', '#teks-footer-copyright'],
        videos: ['#all-videos-container+', '#teks-footer-copyright'],
        posts: ['#instagram-grid+', '#teks-footer-copyright'],
        search: [{ s: '#sr-ringkas', re: /^Mencari/ }, '#teks-footer-copyright'],
        watch: ['#player-title', '#comments-list', '#watch-recommendations-grid+', '#desc-text'],
        livestream: ['#live-viewers-count-text'],
        radio: ['#rd-ket'],
        program: ['#tampil-judul', { s: '#tampil-desc', re: /^\.\.\.$|memuat/i }, '#playlist-container'],
        post: ['#post-media-container', '#post-caption-display', '#other-posts-grid', '#random-video-grid'],
        about: ['#ab-isi'],
        support: ['#chat-body']
    };

    function daftarVideoKosong() {
        try { return typeof videoList !== 'undefined' && !videoList.length; } catch (e) { return false; }
    }
    function terisi(a) {
        var s = (typeof a === 'string') ? a : a.s;
        var re = (typeof a === 'object' && a.re) || RE_BELUM;
        var perluAnak = s.charAt(s.length - 1) === '+';
        if (perluAnak) s = s.slice(0, -1);
        var el = document.querySelector(s);
        if (!el) return true;
        if (el.getClientRects().length === 0) return true;         // disembunyikan (display:none) -> abaikan
        if (re.test(el.textContent || '')) return false;
        if (perluAnak && !el.children.length) return !!(window.videoDataSiap && daftarVideoKosong());
        return true;
    }
    function gambarSiap() {
        var im = document.images;
        for (var i = 0; i < im.length; i++) {
            var r = im[i].getBoundingClientRect();
            if (r.width > 0 && r.top < LAYAR_T && r.bottom > 0 && !im[i].complete) return false;
        }
        return true;
    }
    function dataSiap() {
        var aturan = TUNGGU[halaman];
        if (!aturan) return true;                                   // halaman lain (mis. admin): cukup tunggu 'load'
        if ('videoDataSiap' in window && !window.videoDataSiap) return false;
        for (var i = 0; i < aturan.length; i++) { if (!terisi(aturan[i])) return false; }
        if (Date.now() - mulaiWaktu < 6000 && !gambarSiap()) return false;
        return true;
    }

    function tungguTenang() {
        var mulai = function () { clearTimeout(tenang); tenang = setTimeout(buka, 350); };
        pengamat = new MutationObserver(mulai);
        pengamat.observe(document.body, { childList: true, subtree: true });
        mulai();
        setTimeout(buka, 1600);                                      // halaman yang terus bergerak tetap dibuka
    }
    function cek() {
        if (selesai) return;
        if (dataSiap()) tungguTenang();
        else setTimeout(cek, 120);
    }
    window.addEventListener('load', function () {
        var huruf = (document.fonts && document.fonts.ready) || Promise.resolve();
        huruf.then(cek, cek);
    });
})();

// MODE PERBAIKAN: keluarkan penonton yang halamannya sudah terlanjur terbuka
(function () {
    if (/\/admin(\.html)?$/i.test(location.pathname)) return;
    setInterval(function () {
        fetch('https://luvia-studio-tv-default-rtdb.firebaseio.com/settings/maintenance.json', { cache: 'no-store' })
            .then(function (r) { return r.json(); })
            .then(function (d) { if (d && d.aktif === true) location.reload(); })
            .catch(function () {});
    }, 30000);
})();
