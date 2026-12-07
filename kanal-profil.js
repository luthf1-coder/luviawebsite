/* PROFIL KANAL: deskripsi 2 baris + "selengkapnya" + panel Tentang */
(function () {
    'use strict';
    var asli = document.getElementById('kanal-desk');
    if (!asli) return;

    var ringkas = document.createElement('p');
    ringkas.className = 'kanal-desk kanal-ringkas';
    asli.insertAdjacentElement('afterend', ringkas);
    asli.hidden = true;

    var dialog = null;

    function buat(tag, kelas, teks) {
        var el = document.createElement(tag);
        if (kelas) el.className = kelas;
        if (teks) el.textContent = teks;
        return el;
    }

    // Potong teks supaya pas 2 baris, lalu tempel "...selengkapnya"
    function susun() {
        var teks = asli.textContent.replace(/\s+/g, ' ').trim();
        ringkas.textContent = teks;
        if (!ringkas.clientWidth) return;
        var batas = parseFloat(getComputedStyle(ringkas).lineHeight) * 2 + 2;
        if (ringkas.scrollHeight <= batas) return;

        var potongan = document.createTextNode('');
        var tombol = buat('button', 'kanal-lanjut', 'selengkapnya');
        tombol.type = 'button';
        tombol.setAttribute('aria-haspopup', 'dialog');
        tombol.addEventListener('click', buka);
        ringkas.textContent = '';
        ringkas.append(potongan, tombol);

        var huruf = Array.from(teks), kiri = 0, kanan = huruf.length;
        while (kiri < kanan) {
            var tengah = Math.ceil((kiri + kanan) / 2);
            potongan.nodeValue = huruf.slice(0, tengah).join('').trim() + '… ';
            if (ringkas.scrollHeight <= batas) kiri = tengah;
            else kanan = tengah - 1;
        }
        potongan.nodeValue = huruf.slice(0, kiri).join('').trim() + '… ';
    }

    // "https://www.youtube.com/@nama" menjadi "@nama"
    function namaAkun(link) {
        try {
            var u = new URL(link);
            var akhir = u.pathname.split('/').filter(Boolean).pop();
            return akhir ? '@' + akhir.replace(/^@/, '') : u.hostname;
        } catch (e) { return ''; }
    }

    function buka() {
        if (dialog) dialog.remove();
        dialog = buat('dialog', 'kp-panel');
        dialog.setAttribute('aria-labelledby', 'kp-judul');
        var isi = buat('div', 'kp-isi');

        var kepala = buat('header', 'kp-kepala');
        var foto = buat('img', 'kp-foto');
        var logo = document.querySelector('.kanal-logo');
        foto.src = logo ? logo.src : '';
        foto.alt = '';
        var judul = buat('div', 'kp-judul-wrap');
        var h = buat('h2', '', document.getElementById('kanal-nama').textContent);
        h.id = 'kp-judul';
        var stat = document.querySelector('.kanal-stat');
        judul.append(h, buat('span', '', stat ? stat.textContent.trim() : ''));
        var tutup = buat('button', 'kp-tutup', '✕');
        tutup.type = 'button';
        tutup.setAttribute('aria-label', 'Tutup');
        tutup.addEventListener('click', function () { dialog.close(); });
        kepala.append(foto, judul, tutup);

        var badan = buat('div', 'kp-badan');
        badan.append(buat('h3', '', 'Tentang'), buat('p', 'kp-teks', asli.textContent.trim()));

        var daftar = (typeof webConfig !== 'undefined' && webConfig.sosialMedia) || [];
        if (daftar.length) {
            badan.append(buat('h3', '', 'Temukan kami di'));
            var ul = buat('ul', 'kp-sosial');
            daftar.forEach(function (s) {
                var li = buat('li');
                var a = buat('a');
                a.href = s.link;
                a.target = '_blank';
                a.rel = 'noopener';
                var ikon = buat('img');
                ikon.src = s.gambar;
                ikon.alt = '';
                var t = buat('span', 'kp-akun');
                t.append(buat('b', '', s.nama), buat('small', '', namaAkun(s.link)));
                var panah = buat('span', 'kp-panah', '↗');
                panah.setAttribute('aria-hidden', 'true');
                a.append(ikon, t, panah);
                li.append(a);
                ul.append(li);
            });
            badan.append(ul);
        }

        isi.append(kepala, badan);
        dialog.append(isi);
        // klik area gelap di luar panel = tutup
        dialog.addEventListener('click', function (e) { if (e.target === dialog) dialog.close(); });
        dialog.addEventListener('close', function () { document.documentElement.classList.remove('kp-kunci'); });
        document.body.append(dialog);
        document.documentElement.classList.add('kp-kunci');
        dialog.showModal();
    }

    // Susun ulang saat deskripsi diganti dari admin atau ukuran layar berubah
    new MutationObserver(susun).observe(asli, { childList: true, characterData: true, subtree: true });
    var lebar = 0;
    new ResizeObserver(function (x) {
        var w = Math.round(x[0].contentRect.width);
        if (w !== lebar) { lebar = w; susun(); }
    }).observe(asli.parentElement);
    if (document.fonts) document.fonts.ready.then(susun);
})();
