/* =====================================================================
   admin-musik-reaksi.js  -  tambahan untuk admin.html
   1) Daftar lagu: tampil 8 lagu + tombol "Selengkapnya..."
   2) Keterangan "Total durasi lagu" di daftar putar
   3) Tombol "Export daftar musik yang diputar" (file Excel, A4 landscape)
   4) Tab Rating & Ulasan: bagian Suka / Tidak Suka per video + masukan
   [VERSI 2] Dimuat otomatis dari admin-tambahan.js (lihat PANDUAN).
   ===================================================================== */
(function () {
    'use strict';

    var BATAS = 8;
    function $(id) { return document.getElementById(id); }
    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }

    var HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
    var BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
    // "Kamis, 10 Desember 2026" (waktu Indonesia Barat, UTC+7)
    function tanggalId(ms) {
        var d = new Date(Number(ms) + 7 * 3600 * 1000);
        return HARI[d.getUTCDay()] + ', ' + d.getUTCDate() + ' ' + BULAN[d.getUTCMonth()] + ' ' + d.getUTCFullYear();
    }
    function lamaId(detik) {
        detik = Math.round(Number(detik) || 0);
        var j = Math.floor(detik / 3600), m = Math.floor((detik % 3600) / 60), s = detik % 60;
        var a = [];
        if (j) a.push(j + ' jam');
        if (j || m) a.push(m + ' menit');
        a.push(s + ' detik');
        return a.join(' ');
    }

    // =================================================================
    // 1 & 2 & 3.  DAFTAR LAGU
    // =================================================================
    function pasangMusik() {
        var wadah = $('drv-lagu');
        if (!wadah || typeof window.drvSaring !== 'function' || typeof window.gambarDrv !== 'function') return false;

        var terbuka = false;

        // --- tombol Selengkapnya (di luar #drv-lagu supaya tidak terhapus saat daftar digambar ulang)
        var baris = document.createElement('div');
        baris.style.cssText = 'margin:10px 0 4px; display:none;';
        var tombol = document.createElement('button');
        tombol.type = 'button'; tombol.className = 'btn-edit';
        tombol.onclick = function () { terbuka = !terbuka; terapkanBatas(); };
        baris.appendChild(tombol);
        wadah.parentNode.insertBefore(baris, wadah.nextSibling);

        function terapkanBatas() {
            var kartu = wadah.querySelectorAll('[data-cari]');
            var cari = (($('drv-cari') || {}).value || '').trim();
            if (!kartu.length || cari) { baris.style.display = 'none'; return; }   // saat mencari: tampil semua yang cocok
            var i = 0;
            kartu.forEach(function (k) {
                i++;
                k.style.display = (!terbuka && i > BATAS) ? 'none' : '';
            });
            if (kartu.length <= BATAS) { baris.style.display = 'none'; return; }
            baris.style.display = '';
            tombol.textContent = terbuka ? 'Sembunyikan ▲' : 'Selengkapnya... (' + (kartu.length - BATAS) + ' lagu lagi) ▼';
        }

        var saringAsli = window.drvSaring;
        window.drvSaring = function () { saringAsli.apply(this, arguments); terapkanBatas(); };

        // --- keterangan total durasi + tombol export
        var info = document.createElement('div');
        info.id = 'drv-total-durasi';
        info.style.cssText = 'font-size:13px; line-height:1.7; color:#ddd; background:rgba(255,255,255,0.05); border-left:3px solid #ff914d; border-radius:8px; padding:10px 12px; margin:0 0 12px;';
        var aksi = document.createElement('div');
        aksi.style.cssText = 'display:flex; gap:8px; flex-wrap:wrap; align-items:center; margin:0 0 12px;';
        var bExport = document.createElement('button');
        bExport.type = 'button'; bExport.className = 'btn-edit'; bExport.id = 'drv-export';
        bExport.textContent = '📥 Export daftar musik yang diputar';
        var psn = document.createElement('span');
        psn.id = 'drv-export-pesan'; psn.style.cssText = 'font-size:12px; color:#bbb;';
        aksi.append(bExport, psn);
        var grupCari = $('drv-cari') && $('drv-cari').closest('.admin-form-group');
        var sisip = grupCari || wadah;
        sisip.parentNode.insertBefore(info, sisip);
        sisip.parentNode.insertBefore(aksi, sisip);
        bExport.onclick = exportExcel;

        // Total = penjumlahan durasi (detik) yang SUDAH tersimpan di database untuk tiap lagu.
        // Durasi diukur sekali saat lagu ditambahkan; kalau durasi sebuah lagu berubah, total ikut berubah.
        function hitungTotal() {
            var l = (typeof window.drvDaftar === 'function') ? window.drvDaftar() : [];
            if (typeof drvLagu !== 'undefined' && drvLagu === null) { info.textContent = '⏱️ Total durasi lagu: memuat...'; return; }
            var dipakai = 0, sSemua = 0, sDipakai = 0, takTerbaca = 0;
            l.forEach(function (t) {
                var d = Math.max(0, Number(t.dur) || 0);
                sSemua += d;
                if (t.pakai === true) { dipakai++; sDipakai += d; }
                if (!(t.dur > 0)) takTerbaca++;
            });
            info.innerHTML = '⏱️ <b>Total durasi lagu</b> (semua lagu di daftar putar disatukan): <span style="color:#ff914d; font-weight:bold;">' + lamaId(sSemua) +
                '</span> <span style="color:#999;">(' + l.length + ' lagu)</span>' +
                '<br><span style="color:#999; font-size:12px;">Yang dicentang "Diputar" saja: ' + lamaId(sDipakai) + ' (' + dipakai + ' lagu)' +
                (takTerbaca ? ' • ⚠️ ' + takTerbaca + ' lagu durasinya belum terbaca' : '') + '</span>';
        }
        var gambarAsli = window.gambarDrv;
        window.gambarDrv = function () { gambarAsli.apply(this, arguments); hitungTotal(); };
        hitungTotal();
        terapkanBatas();
        return true;
    }

    function muatExcelJS() {
        if (window.ExcelJS) return Promise.resolve();
        return new Promise(function (ok, gagal) {
            var s = document.createElement('script');
            s.src = 'https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js';
            s.onload = ok;
            s.onerror = function () { gagal(new Error('Pustaka Excel gagal dimuat. Periksa koneksi internet lalu coba lagi.')); };
            document.head.appendChild(s);
        });
    }

    var sedangExport = false;
    async function exportExcel() {
        if (sedangExport) return;
        var psn = $('drv-export-pesan'), btn = $('drv-export');
        function pesan(t, w) { psn.textContent = t; psn.style.color = w || '#bbb'; }
        var lagu = (typeof window.drvDaftar === 'function' ? window.drvDaftar() : []);   // SEMUA lagu di daftar putar (bukan hanya yang baru)
        if (!lagu.length) { pesan('Belum ada lagu untuk diexport.', '#ff6b6b'); return; }
        sedangExport = true; btn.disabled = true; pesan('Menyiapkan file Excel...');
        try {
            await muatExcelJS();
            var wb = new ExcelJS.Workbook();
            wb.creator = 'LUVIA STUDIO TV'; wb.created = new Date();
            var ws = wb.addWorksheet('Sheet1', {
                pageSetup: {
                    paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0,
                    horizontalCentered: true,
                    margins: { left: 0.7, right: 0.7, top: 0.75, bottom: 0.75, header: 0.3, footer: 0.3 }
                }
            });
            ws.columns = [{ width: 6 }, { width: 38 }, { width: 24 }, { width: 34 }, { width: 28 }, { width: 24 }];
            var garis = { style: 'thin', color: { argb: 'FF000000' } };
            var kotak = { top: garis, left: garis, bottom: garis, right: garis };

            ws.mergeCells('A1:F1');
            var j = ws.getCell('A1');
            j.value = 'Daftar Musik di Station Admin Luvia TV';
            j.font = { name: 'Bahnschrift SemiBold SemiConden', size: 14, bold: true };
            j.alignment = { horizontal: 'center', vertical: 'middle' };
            ws.getRow(1).height = 26.25;

            ws.mergeCells('A3:C3');
            var u = ws.getCell('A3');
            u.value = 'Update: ' + tanggalId(Date.now());
            u.font = { name: 'Calibri', size: 12 };
            u.alignment = { horizontal: 'left', vertical: 'middle' };

            var kepala = ['No.', 'Nama Musik', 'Artis', 'Sumber/Link', 'Waktu Ditambahkan', 'Total Diputar'];
            var h = ws.getRow(4);
            h.height = 34.5;
            kepala.forEach(function (t, i) {
                var c = h.getCell(i + 1);
                c.value = t;
                c.font = { name: 'Calibri', size: 11, bold: true };
                c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD9D9D9' } };
                c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
                c.border = kotak;
            });

            lagu.forEach(function (t, i) {
                var r = ws.getRow(5 + i);
                var sumber = t.src === 'drive' ? 'drive' : (t.src === 'kv' ? 'cloudflare' : (t.url || t.sumber || 'link'));
                var nilai = [
                    i + 1,
                    t.title || 'Tanpa judul',
                    t.artist || 'Tidak diketahui',
                    sumber,
                    t.tambah ? tanggalId(t.tambah) : '-',
                    (t.dur > 0 ? lamaId(t.dur) : '-')
                ];
                nilai.forEach(function (v, k) {
                    var c = r.getCell(k + 1);
                    c.value = v;
                    c.font = { name: 'Calibri', size: 11 };
                    c.border = kotak;
                    c.alignment = { horizontal: (k === 1 || k === 2) ? 'left' : 'center', vertical: 'middle', wrapText: true };
                });
                if (t.src === 'link' && /^https?:\/\//i.test(t.url || '')) {
                    var c4 = r.getCell(4);
                    c4.value = { text: t.url, hyperlink: t.url };
                    c4.font = { name: 'Calibri', size: 11, color: { argb: 'FF0563C1' }, underline: true };
                }
            });

            var akhir = 5 + lagu.length;
            var totalDetik = 0;
            lagu.forEach(function (t) { totalDetik += Math.max(0, Number(t.dur) || 0); });
            ws.mergeCells('A' + akhir + ':E' + akhir);
            var lb = ws.getCell('A' + akhir);
            lb.value = 'TOTAL DURASI SEMUA LAGU (' + lagu.length + ' lagu)';
            lb.font = { name: 'Calibri', size: 11, bold: true };
            lb.alignment = { horizontal: 'right', vertical: 'middle' };
            lb.border = kotak;
            for (var q = 2; q <= 5; q++) ws.getCell(akhir, q).border = kotak;
            var tt = ws.getCell('F' + akhir);
            tt.value = lamaId(totalDetik);
            tt.font = { name: 'Calibri', size: 11, bold: true };
            tt.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD9D9D9' } };
            tt.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
            tt.border = kotak;
            ws.getRow(akhir).height = 30;

            ws.pageSetup.printTitlesRow = '4:4';
            ws.pageSetup.printArea = 'A1:F' + akhir;
            ws.headerFooter.oddFooter = '&CHalaman &P dari &N';

            var buf = await wb.xlsx.writeBuffer();
            var blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
            var a = document.createElement('a');
            a.href = URL.createObjectURL(blob);
            a.download = 'Daftar Musik di Station Admin Luvia TV.xlsx';
            document.body.appendChild(a); a.click(); a.remove();
            setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
            pesan('✅ File Excel diunduh (' + lagu.length + ' lagu, total ' + lamaId(totalDetik) + ').', '#53fc18');
        } catch (e) {
            console.error(e);
            pesan('Gagal membuat file: ' + (e && e.message ? e.message : e), '#ff6b6b');
        }
        sedangExport = false; btn.disabled = false;
    }

    // =================================================================
    // 4.  SUKA / TIDAK SUKA di tab "Rating & Ulasan"
    //     Data: video_reaksi/<id>/<uid> = {v:'suka'|'tidak', waktu, nama}
    //           video_reaksi_saran/<push> = {target, judul, teks, uid, nama, waktu, selesai}
    //     Cara tampil dibuat sama seperti Rating & Ulasan (per pengguna, avatar + nama).
    // =================================================================
    var rxSiap = false, rxData = {}, rxSaran = {}, rxManual = {}, rxFilter = 'semua';

    function bersihId(s) { return String(s).replace(/[.#$\[\]\/]/g, '_').slice(0, 80); }
    function judulDari(id) {
        if (id === 'livestream') return '🔴 Live Streaming';
        if (id === 'radio') return '📻 Radio (LUVIA MUSIC STATION)';
        var v = (typeof videoListSemua !== 'undefined' ? videoListSemua : []).find(function (x) { return bersihId(x.id) === id; });
        if (v && v.title) return v.title;
        var m = rxManual[id];
        if (m && (m.title || m.judul)) return m.title || m.judul;
        return id;
    }
    function waktuId(ts) {
        if (typeof ratingWaktu === 'function') { try { return ratingWaktu(ts); } catch (e) {} }
        if (!ts) return '-';
        try { return new Date(ts).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta' }); }
        catch (e) { return new Date(ts).toLocaleString(); }
    }
    function namaDari(uid, cadangan) {
        if (typeof namaTampil === 'function') return namaTampil(uid, cadangan);
        return cadangan || 'Pengunjung';
    }
    function avatar(nama) {
        if (typeof buatAvatar === 'function') return buatAvatar(nama !== 'Pengunjung' ? nama : '', { kelas: 'rt-ava', ukuran: 42 });
        return '';
    }

    function buatKerangka() {
        var panel = $('tab-rating');
        if (!panel || $('rx-admin')) return;
        var st = document.createElement('style');
        st.textContent =
            '#rx-admin{margin-top:38px;border-top:1px solid #333;padding-top:22px;}' +
            '#rx-admin h3,#rx-admin h4{margin:0 0 10px;}' +
            '#rx-admin .rx-kartu{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin:0 0 18px;}' +
            '#rx-admin .rx-k{background:rgba(255,255,255,0.05);border:1px solid #333;border-radius:12px;padding:12px;}' +
            '#rx-admin .rx-k b{display:block;font-size:22px;margin-top:2px;}' +
            '#rx-admin .rx-k small{color:#999;}' +
            '#rx-admin .rx-bar{display:grid;grid-template-columns:24px minmax(0,1fr) 54px;gap:8px;align-items:center;margin:7px 0;font-size:13px;}' +
            '#rx-admin .rx-bar .j{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin-bottom:3px;}' +
            '#rx-admin .rx-trek{height:8px;border-radius:99px;background:rgba(255,255,255,0.08);overflow:hidden;}' +
            '#rx-admin .rx-trek i{display:block;height:100%;background:linear-gradient(90deg,#8c52ff,#ff914d);border-radius:99px;}' +
            '#rx-admin .rx-tabel{width:100%;border-collapse:collapse;font-size:13px;}' +
            '#rx-admin .rx-tabel th,#rx-admin .rx-tabel td{padding:8px 6px;border-bottom:1px solid #2a2a2a;text-align:left;vertical-align:top;}' +
            '#rx-admin .rx-tabel th.n,#rx-admin .rx-tabel td.n{text-align:center;white-space:nowrap;}' +
            '#rx-admin .rx-wrap{overflow-x:auto;}' +
            '#rx-admin .rx-lihat{background:none;border:0;color:#ff914d;cursor:pointer;font-size:12px;padding:0;}' +
            '#rx-admin .rx-det td{background:rgba(255,255,255,0.03);font-size:12px;line-height:1.7;color:#ccc;}' +
            '#rx-admin .rx-kosong{color:#999;font-size:13px;}';
        document.head.appendChild(st);
        var s = document.createElement('div');
        s.id = 'rx-admin';
        s.innerHTML =
            '<h3>👍 Suka & Tidak Suka</h3>' +
            '<p style="color:#999;font-size:12px;margin:0 0 14px;">Jumlah suka dan tidak suka dari semua video, live streaming, dan radio. Terpisah dari rating bintang di atas.</p>' +
            '<div class="rx-kartu" id="rx-kartu"></div>' +
            '<h4>🏆 Paling disukai</h4><div id="rx-top" style="margin-bottom:22px;"><p class="rx-kosong">Memuat...</p></div>' +
            '<h4>📊 Semua video</h4><div class="rx-wrap" id="rx-tabel" style="margin-bottom:26px;"></div>' +
            '<h4>💬 Masukan dari tombol Tidak Suka</h4>' +
            '<div class="rt-filter" id="rx-filter">' +
                '<button type="button" class="aktif" data-f="semua">Semua masukan (0)</button>' +
                '<button type="button" data-f="selesai">Sudah terpenuhi (0)</button>' +
                '<button type="button" data-f="belum">Belum terpenuhi (0)</button>' +
            '</div>' +
            '<div id="rx-saran"><p class="rx-kosong">Memuat...</p></div>';
        panel.appendChild(s);
        s.querySelectorAll('#rx-filter button').forEach(function (b) {
            b.onclick = function () { rxFilter = b.dataset.f; gambarSaran(); };
        });
        // tombol "Lihat siapa" (buka/tutup daftar nama)
        $('rx-tabel').addEventListener('click', function (e) {
            var t = e.target.closest('[data-det]');
            if (!t) return;
            var r = document.getElementById('rx-det-' + t.getAttribute('data-det'));
            if (r) r.hidden = !r.hidden;
        });
    }

    function hitungReaksi() {
        var hasil = [];
        Object.keys(rxData).forEach(function (id) {
            var d = rxData[id];
            if (!d || typeof d !== 'object') return;
            var o = { id: id, judul: judulDari(id), suka: [], tidak: [] };
            Object.keys(d).forEach(function (uid) {
                var x = d[uid];
                if (!x || typeof x !== 'object') return;                 // abaikan angka lama
                var rec = { uid: uid, nama: namaDari(uid, x.nama), waktu: x.waktu || 0 };
                if (x.v === 'suka') o.suka.push(rec); else if (x.v === 'tidak') o.tidak.push(rec);
            });
            if (o.suka.length || o.tidak.length) hasil.push(o);
        });
        return hasil.sort(function (a, b) { return b.suka.length - a.suka.length || a.tidak.length - b.tidak.length; });
    }
    function daftarNama(l) {
        return l.length ? l.sort(function (a, b) { return b.waktu - a.waktu; }).map(function (r) { return esc(r.nama); }).join(', ') : '-';
    }

    function gambarReaksi() {
        if (!$('rx-kartu')) return;
        var baris = hitungReaksi();
        var tS = 0, tT = 0;
        baris.forEach(function (b) { tS += b.suka.length; tT += b.tidak.length; });
        var juara = baris.length && baris[0].suka.length > 0 ? baris[0] : null;
        $('rx-kartu').innerHTML =
            '<div class="rx-k"><small>Total suka</small><b>' + tS + '</b></div>' +
            '<div class="rx-k"><small>Total tidak suka</small><b>' + tT + '</b></div>' +
            '<div class="rx-k"><small>Paling disukai</small><b style="font-size:14px;line-height:1.4;">' + (juara ? esc(juara.judul) + '<br><span style="color:#ff914d;">' + juara.suka.length + ' suka</span>' : '-') + '</b></div>';

        var top = baris.filter(function (b) { return b.suka.length > 0; }).slice(0, 10);
        var maks = top.length ? top[0].suka.length : 1;
        $('rx-top').innerHTML = top.length ? top.map(function (b, i) {
            return '<div class="rx-bar"><span>' + (i + 1) + '.</span><div><div class="j">' + esc(b.judul) + '</div>' +
                '<div class="rx-trek"><i style="width:' + Math.max(3, Math.round(b.suka.length / maks * 100)) + '%"></i></div></div>' +
                '<b style="text-align:right;">' + b.suka.length + '</b></div>';
        }).join('') : '<p class="rx-kosong">Belum ada yang menekan suka.</p>';

        $('rx-tabel').innerHTML = baris.length ?
            '<table class="rx-tabel"><tr><th>Video</th><th class="n">👍 Suka</th><th class="n">👎 Tidak suka</th><th class="n">% suka</th><th></th></tr>' +
            baris.map(function (b, i) {
                var tot = b.suka.length + b.tidak.length;
                return '<tr><td>' + esc(b.judul) + '</td><td class="n">' + b.suka.length + '</td><td class="n">' + b.tidak.length + '</td>' +
                    '<td class="n">' + (tot ? Math.round(b.suka.length / tot * 100) + '%' : '-') + '</td>' +
                    '<td class="n"><button type="button" class="rx-lihat" data-det="' + i + '">Lihat siapa</button></td></tr>' +
                    '<tr class="rx-det" id="rx-det-' + i + '" hidden><td colspan="5"><b>👍 Suka:</b> ' + daftarNama(b.suka) + '<br><b>👎 Tidak suka:</b> ' + daftarNama(b.tidak) + '</td></tr>';
            }).join('') + '</table>' : '<p class="rx-kosong">Belum ada data.</p>';
    }

    window.rxTandai = function (id, selesai) { firebase.database().ref('video_reaksi_saran/' + id).update({ selesai: !!selesai }); };
    window.rxHapus = function (id) {
        var jalan = function () { firebase.database().ref('video_reaksi_saran/' + id).remove(); };
        if (typeof tampilKonfirmasi === 'function') {
            tampilKonfirmasi('Hapus masukan ini secara permanen?', { judul: 'Hapus masukan', ya: 'Hapus', bahaya: true }).then(function (ok) { if (ok) jalan(); });
        } else if (confirm('Hapus masukan ini secara permanen?')) jalan();
    };

    function gambarSaran() {
        var w = $('rx-saran');
        if (!w) return;
        var semua = Object.keys(rxSaran).map(function (k) { return Object.assign({ id: k }, rxSaran[k]); })
            .filter(function (m) { return m && String(m.teks || '').trim() !== ''; });
        var selesai = semua.filter(function (m) { return m.selesai === true; });
        var belum = semua.filter(function (m) { return m.selesai !== true; });
        var tb = document.querySelectorAll('#rx-filter button');
        if (tb.length === 3) {
            tb[0].textContent = 'Semua masukan (' + semua.length + ')';
            tb[1].textContent = 'Sudah terpenuhi (' + selesai.length + ')';
            tb[2].textContent = 'Belum terpenuhi (' + belum.length + ')';
            tb.forEach(function (b) { b.classList.toggle('aktif', b.dataset.f === rxFilter); });
        }
        var tampil = rxFilter === 'selesai' ? selesai : (rxFilter === 'belum' ? belum : semua);

        var grup = {};
        tampil.forEach(function (m) {
            var kunci = m.uid || ('anon-' + m.id);
            var g = grup[kunci] = grup[kunci] || { uid: m.uid || '', cadangan: '', items: [] };
            if (m.nama) g.cadangan = m.nama;
            g.items.push(m);
        });
        var daftar = Object.keys(grup).map(function (k) {
            var g = grup[k];
            g.items.sort(function (a, b) { return (b.waktu || 0) - (a.waktu || 0); });
            g.terbaru = g.items[0].waktu || 0;
            g.nama = namaDari(g.uid, g.cadangan);
            return g;
        }).sort(function (a, b) { return b.terbaru - a.terbaru; });

        w.innerHTML = daftar.length ? daftar.map(function (g) {
            return '<div class="rt-user">' +
                '<div class="rt-user-head">' + avatar(g.nama) +
                    '<div><div class="rt-nama">' + esc(g.nama) + '</div><div class="rt-sub">' + g.items.length + ' masukan</div></div></div>' +
                g.items.map(function (m) {
                    var ok = m.selesai === true;
                    return '<div class="rt-rev' + (ok ? ' selesai' : '') + '">' +
                        '<div class="rt-head"><span style="color:#ff914d;font-weight:600;">👎 ' + esc(m.judul || judulDari(m.target)) + '</span>' +
                            '<span class="rt-waktu">' + esc(waktuId(m.waktu)) + '</span></div>' +
                        '<div class="rt-teks">' + esc(m.teks) + '</div>' +
                        '<div class="rt-aksi">' +
                            '<label class="rt-cek' + (ok ? ' selesai' : '') + '"><input type="checkbox" ' + (ok ? 'checked' : '') +
                                ' onchange="rxTandai(\'' + esc(m.id) + '\', this.checked)"> ' + (ok ? 'Sudah terpenuhi' : 'Tandai terpenuhi') + '</label>' +
                            '<button type="button" class="rt-hapus" onclick="rxHapus(\'' + esc(m.id) + '\')">🗑️ Hapus</button>' +
                        '</div></div>';
                }).join('') +
            '</div>';
        }).join('') : '<p class="rx-kosong">Belum ada masukan di kategori ini.</p>';
    }

    function muatReaksi() {
        if (rxSiap) return;
        rxSiap = true;
        buatKerangka();
        var db = firebase.database();
        if (typeof mulaiNamaUid === 'function') mulaiNamaUid();                  // nama pengguna terkini
        window.addEventListener('luvia-nama-uid', function () { gambarReaksi(); gambarSaran(); });
        db.ref('videos_manual').once('value').then(function (s) { rxManual = s.val() || {}; gambarReaksi(); gambarSaran(); }).catch(function () {});
        db.ref('video_reaksi').on('value', function (s) { rxData = s.val() || {}; gambarReaksi(); },
            function (e) { $('rx-top').innerHTML = '<p class="rx-kosong" style="color:#ff6b6b;">Gagal memuat: ' + esc(e.message) + ' (pastikan Rules Firebase sudah ditambah, lihat PANDUAN).</p>'; });
        db.ref('video_reaksi_saran').on('value', function (s) { rxSaran = s.val() || {}; gambarSaran(); },
            function (e) { $('rx-saran').innerHTML = '<p class="rx-kosong" style="color:#ff6b6b;">Gagal memuat masukan: ' + esc(e.message) + ' (pastikan Rules Firebase sudah ditambah, lihat PANDUAN).</p>'; });
    }

    // ---------------- Pasang semuanya ----------------
    function pasang() {
        pasangMusik();
        buatKerangka();
        if (typeof window.muatRating === 'function') {
            var asli = window.muatRating;
            window.muatRating = function () { var r = asli.apply(this, arguments); muatReaksi(); return r; };
        } else {
            var b = document.querySelector('.tab-btn[onclick*="tab-rating"]');
            if (b) b.addEventListener('click', muatReaksi);
        }
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', pasang); else pasang();
})();
