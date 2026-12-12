/* =====================================================================
   index-fx.js  -  Animasi scroll, teks hero berurutan, cahaya kursor,
                   riak "cair" saat hover, dan status LIVE kartu baru.
   Dipasang di index.html PALING BAWAH (setelah script yang sudah ada).
   ===================================================================== */
(function () {
    'use strict';
    var root = document.documentElement;
    var hemat = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

    // ---------- A. TEKS HERO BERGANTIAN ----------
    function tandaiSlide() {
        var items = document.querySelectorAll('#carousel-inner .carousel-item');
        if (!items.length) return;
        var dots = document.querySelectorAll('#carousel-indicators .dot');
        var aktif = 0;
        for (var i = 0; i < dots.length; i++) { if (dots[i].classList.contains('active')) { aktif = i; break; } }
        for (var j = 0; j < items.length; j++) items[j].classList.toggle('fx-aktif', j === aktif);
        root.classList.add('fx-slide-ok');
    }
    try {
        if (typeof window.updateCarousel === 'function') {
            var asli = window.updateCarousel;
            window.updateCarousel = function () { var h = asli.apply(this, arguments); try { tandaiSlide(); } catch (e) {} return h; };
        }
        var inner = document.getElementById('carousel-inner');
        if (inner && window.MutationObserver) new MutationObserver(tandaiSlide).observe(inner, { childList: true });
    } catch (e) {}
    tandaiSlide();
    setInterval(tandaiSlide, 2500);   // cadangan: kalau ada yang terlewat, diperbaiki otomatis

    // ---------- B. ANIMASI SAAT SCROLL ----------
    var DAFTAR = [
        ['.header-recommendation', 'left'],
        ['#projects .container > h2', 'left'],
        ['.lvx-head', 'left'],
        ['.lvx-item', 'up'],
        ['.slider-card', 'x'],
        ['.projects .card', 'up'],
        ['footer', 'fade']
    ];
    var io = null;
    if (!hemat && 'IntersectionObserver' in window) {
        io = new IntersectionObserver(function (daftar) {
            daftar.forEach(function (it) {
                if (!it.isIntersecting) return;
                var el = it.target;
                io.unobserve(el);
                requestAnimationFrame(function () { el.classList.add('fx-in'); });
                // setelah selesai, kembalikan ke gaya asli supaya efek hover bawaan tidak terganggu
                setTimeout(function () {
                    el.classList.remove('fx-reveal', 'fx-in');
                    el.style.removeProperty('--fx-d');
                    el.removeAttribute('data-dir');
                }, 1900);
            });
        }, { threshold: 0.12, rootMargin: '0px 0px -6% 0px' });
    }

    // tahan animasi scroll sampai skeleton loading selesai
    var antreAmati = [];
    function amati(el) {
        if (window.LUVIA_SIAP === false) antreAmati.push(el);
        else io.observe(el);
    }
    window.addEventListener('luviasiap', function () {
        setTimeout(function () {
            for (var i = 0; i < antreAmati.length; i++) io.observe(antreAmati[i]);
            antreAmati = [];
        }, 80);
    });

   
    function tandaiScroll() {
        if (!io) return;
        DAFTAR.forEach(function (d) {
            var list = document.querySelectorAll(d[0]);
            for (var i = 0; i < list.length; i++) {
                var el = list[i];
                if (el.getAttribute('data-fx')) continue;
                el.setAttribute('data-fx', '1');
                el.setAttribute('data-dir', d[1]);
                el.style.setProperty('--fx-d', (i % 6) * 80 + 'ms');
                el.classList.add('fx-reveal');
               amati(el);
            }
        });
    }
    var jadwal = 0;
    function jadwalkan() { cancelAnimationFrame(jadwal); jadwal = requestAnimationFrame(tandaiScroll); }
    tandaiScroll();
    // kartu video & program dibuat belakangan oleh script lain -> pantau terus
    ['home-recommendations-slider', 'home-trending-slider', 'dynamic-programs-container'].forEach(function (id) {
        var el = document.getElementById(id);
        if (el && window.MutationObserver) new MutationObserver(jadwalkan).observe(el, { childList: true });
    });

    // ---------- C. CAHAYA MENGIKUTI KURSOR / JARI ----------
    document.addEventListener('pointermove', function (e) {
        var t = e.target;
        var k = t && t.closest ? t.closest('.lvx-card, .projects .card') : null;
        if (!k) return;
        var r = k.getBoundingClientRect();
        k.style.setProperty('--mx', (e.clientX - r.left) + 'px');
        k.style.setProperty('--my', (e.clientY - r.top) + 'px');
    }, { passive: true });
    document.addEventListener('pointerdown', function (e) {
        var t = e.target;
        var k = t && t.closest ? t.closest('.lvx-card, .projects .card') : null;
        if (!k) return;
        var r = k.getBoundingClientRect();
        k.style.setProperty('--mx', (e.clientX - r.left) + 'px');
        k.style.setProperty('--my', (e.clientY - r.top) + 'px');
    }, { passive: true });

    // ---------- D. RIAK "CAIR" PADA GAMBAR KARTU (hanya perangkat dengan mouse) ----------
    try {
        if (!hemat && window.matchMedia && window.matchMedia('(hover: hover)').matches) {
            var NS = 'http://www.w3.org/2000/svg';
            var svg = document.createElementNS(NS, 'svg');
            svg.setAttribute('aria-hidden', 'true');
            svg.setAttribute('width', '0'); svg.setAttribute('height', '0');
            svg.style.cssText = 'position:absolute;width:0;height:0;pointer-events:none';
            svg.innerHTML =
                '<filter id="fx-cair" x="-4%" y="-4%" width="108%" height="108%" color-interpolation-filters="sRGB">' +
                '<feTurbulence id="fx-noise" type="fractalNoise" baseFrequency="0.010 0.016" numOctaves="2" seed="7" result="n"/>' +
                '<feDisplacementMap id="fx-geser" in="SourceGraphic" in2="n" scale="0" xChannelSelector="R" yChannelSelector="G"/>' +
                '</filter>';
            document.body.appendChild(svg);
            var noise = svg.querySelector('#fx-noise'), geser = svg.querySelector('#fx-geser');
            var kuat = 0, target = 0, gambar = null, jalan = 0, t0 = 0;

            var tAkhir = 0;
            function putar(t) {
                if (t - tAkhir < 32) { jalan = requestAnimationFrame(putar); return; }   // sekitar 30 kali per detik
                tAkhir = t;
                if (!t0) t0 = t;
                kuat += (target - kuat) * 0.2;                        // naik/turun mulus
                var gerak = (t - t0) / 1000;
                noise.setAttribute('baseFrequency', (0.010 + Math.sin(gerak * 0.9) * 0.003).toFixed(4) + ' ' + (0.016 + Math.cos(gerak * 0.7) * 0.004).toFixed(4));
                geser.setAttribute('scale', kuat.toFixed(2));
                if (target === 0 && kuat < 0.4) {                       // sudah tenang -> lepas filter
                    if (gambar) gambar.style.filter = '';
                    gambar = null; jalan = 0; t0 = 0; return;
                }
                jalan = requestAnimationFrame(putar);
            }
            document.addEventListener('pointerover', function (e) {
                var k = e.target.closest ? e.target.closest('.lvx-card') : null;
                if (!k || e.pointerType === 'touch') return;
                var img = k.querySelector('.lvx-media img');
                if (!img) return;
                if (img !== gambar) {
                    if (gambar) gambar.style.filter = '';
                    gambar = img; img.style.filter = 'url(#fx-cair)';
                }
                target = 16;
                if (!jalan) jalan = requestAnimationFrame(putar);
            });
            document.addEventListener('pointerout', function (e) {
                var k = e.target.closest ? e.target.closest('.lvx-card') : null;
                if (!k || (e.relatedTarget && k.contains(e.relatedTarget))) return;
                target = 0;
            });
        }
    } catch (e) {}

    // ---------- E. STATUS LIVE PADA KARTU LIVE STREAMING BARU ----------
    try {
        if (typeof updateKickBadgeStatus === 'function') updateKickBadgeStatus('kick-feature-badge');
    } catch (e) {}
})();
