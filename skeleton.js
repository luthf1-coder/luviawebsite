// ============================================================
// SKELETON LOADING (dipakai semua halaman, dipasang di <head>)
// Isi halaman disembunyikan sampai siap. Kerangka digambar murni
// dengan CSS (tanpa elemen & gambar tambahan), jadi sangat hemat RAM.
// ============================================================
(function () {
    'use strict';
    var BATAS_MAKS = 7000;   // paling lama menunggu (ms), supaya tidak macet di internet lambat
    var akar = document.documentElement;
    var b = 'linear-gradient(#1c1930,#1c1930)';   // warna "tulang"
    var gaya = document.createElement('style');
    gaya.textContent =
        'html.sk-muat body{opacity:0!important;pointer-events:none}' +
        '#sk-lapis{position:fixed;inset:0;z-index:2147483646;overflow:hidden;background-color:#0a0910;background-repeat:no-repeat;' +
        'background-image:' + [b, b, b, b, b, b, b, b, b].join(',') + ';' +
        'background-size:36px 36px,40% 20px,36px 36px,92% 52vw,70% 18px,45% 14px,44% 26vw,44% 26vw,60% 14px;' +
        'background-position:4% 14px,50% 22px,96% 14px,50% 72px,4% calc(52vw + 92px),4% calc(52vw + 120px),4% calc(52vw + 156px),96% calc(52vw + 156px),4% calc(78vw + 172px)}' +
        '@media(min-width:800px){#sk-lapis{background-size:36px 36px,24% 20px,36px 36px,62% 34vw,40% 20px,26% 14px,28% 15vw,28% 15vw,28% 15vw;' +
        'background-position:3% 14px,50% 22px,97% 14px,4% 76px,4% calc(34vw + 96px),4% calc(34vw + 126px),96% 76px,96% calc(15vw + 92px),96% calc(30vw + 108px)}}' +
        '#sk-lapis::after{content:"";position:fixed;top:0;bottom:0;left:0;width:45%;pointer-events:none;' +
        'background:linear-gradient(90deg,transparent,rgba(255,255,255,.07),transparent);animation:sk-kilau 1.3s linear infinite;transform:translateX(-100%)}' +
        '@keyframes sk-kilau{to{transform:translateX(330%)}}' +
        '@media(prefers-reduced-motion:reduce){#sk-lapis::after{display:none}}';
    (document.head || akar).appendChild(gaya);
    var lapis = document.createElement('div');    // cuma 1 elemen untuk seluruh kerangka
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
    }
    // Menunggu database tersambung (maks 2 detik), supaya isi dari Firebase sempat masuk
    function tungguData() {
        return new Promise(function (lanjut) {
            setTimeout(lanjut, 2000);
            try {
                var ref = firebase.database().ref('.info/connected');
                var cek = function (s) { if (s.val() === true) { ref.off('value', cek); lanjut(); } };
                ref.on('value', cek);
            } catch (e) { lanjut(); }
        });
    }
    // Setelah itu tunggu sampai halaman berhenti berubah sebentar
    function tungguTenang() {
        var mulai = function () { clearTimeout(tenang); tenang = setTimeout(buka, 450); };
        pengamat = new MutationObserver(mulai);
        pengamat.observe(document.body, { childList: true, subtree: true });
        mulai();
        setTimeout(buka, 1800);   // halaman yang terus bergerak (slider, jam) tetap dibuka
    }
    window.addEventListener('load', function () {
        var huruf = (document.fonts && document.fonts.ready) || Promise.resolve();
        huruf.then(tungguData).then(tungguTenang, buka);
    });
})();
