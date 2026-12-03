// ============================================================
// Mesin jadwal radio tiruan (dipakai radio.html dan admin.html)
// Semua pendengar menghitung hal yang sama dari: jam server + daftar lagu,
// jadi semuanya mendengar lagu & detik yang sama tanpa server radio.
// ============================================================
(function (root) {
    'use strict';

    function ms(detik) { return Math.max(0, Math.round(Number(detik) * 1000) || 0); }

    // Pengacak yang hasilnya selalu sama untuk "bibit" yang sama
    function acakBibit(bibit) {
        let a = (Math.imul((bibit | 0) + 0x9E3779B9, 0x85EBCA6B) ^ 0xC2B2AE35) >>> 0;
        return function () {
            a = (a + 0x6D2B79F5) >>> 0;
            let t = a;
            t = Math.imul(t ^ (t >>> 15), t | 1);
            t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }
    function urutanRonde(n, acak, ronde) {
        const idx = [];
        for (let i = 0; i < n; i++) idx.push(i);
        if (!acak || n < 2) return idx;
        const r = acakBibit(ronde % 2147483647);
        for (let i = n - 1; i > 0; i--) {
            const j = Math.floor(r() * (i + 1));
            const x = idx[i]; idx[i] = idx[j]; idx[j] = x;
        }
        return idx;
    }

    // opsi: { epoch, urutan:'urut'|'acak', lagu:[{dur,...}], jeda:{aktif, mode, daftar:[{dur,...}]} }
    function siapkan(opsi) {
        const lagu = (opsi.lagu || []).filter(l => ms(l.dur) >= 1000);
        const jedaAktif = !!(opsi.jeda && opsi.jeda.aktif);
        const jedaList = jedaAktif ? (opsi.jeda.daftar || []).filter(j => ms(j.dur) >= 500) : [];
        const semua = jedaList.length > 0 && opsi.jeda.mode === 'semua';
        const N = lagu.length, J = jedaList.length;
        if (!N) return null;
        const totalLagu = lagu.reduce((s, l) => s + ms(l.dur), 0);
        const jedaSetelah = g => {
            if (!J) return [];
            return semua ? jedaList : [jedaList[((g % J) + J) % J]];
        };
        const panjangRonde = c => {
            let s = totalLagu;
            for (let i = 0; i < N; i++) jedaSetelah(c * N + i).forEach(j => { s += ms(j.dur); });
            return s;
        };
        // Pola jeda "bergantian" berulang tiap J ronde
        const P = (J > 0 && !semua) ? J : 1;
        const panjang = [];
        let S = 0;
        for (let k = 0; k < P; k++) { panjang.push(panjangRonde(k)); S += panjang[k]; }
        return { lagu, N, J, P, S, panjang, jedaSetelah, acak: opsi.urutan === 'acak', epoch: Number(opsi.epoch) || 0 };
    }

    // Mengembalikan item yang sedang berbunyi pada waktu `sekarang` (ms)
    function hitung(opsi, sekarang, ter) {
        const m = ter || siapkan(opsi);
        if (!m || m.S <= 0) return null;
        let t = Math.max(0, sekarang - m.epoch);
        const q = Math.floor(t / m.S);
        let r = t - q * m.S;
        let k = 0;
        while (k < m.P - 1 && r >= m.panjang[k]) { r -= m.panjang[k]; k++; }
        const c = q * m.P + k;
        const urut = urutanRonde(m.N, m.acak, c);
        let awal = sekarang - r;                       // waktu mulai ronde ini
        for (let i = 0; i < m.N; i++) {
            const l = m.lagu[urut[i]], d = ms(l.dur);
            if (r < d) return { jenis: 'lagu', item: l, offsetMs: r, mulai: sekarang - r, durMs: d, kunci: c + ':' + i + ':l' };
            r -= d; awal += d;
            const js = m.jedaSetelah(c * m.N + i);
            for (let x = 0; x < js.length; x++) {
                const dj = ms(js[x].dur);
                if (r < dj) return { jenis: 'jeda', item: js[x], offsetMs: r, mulai: sekarang - r, durMs: dj, kunci: c + ':' + i + ':j' + x };
                r -= dj; awal += dj;
            }
        }
        // Pengaman pembulatan: mulai ronde berikutnya
        return hitung(opsi, sekarang + 1, m);
    }

    // Beberapa lagu terakhir yang sudah diputar (tanpa jeda), terbaru lebih dulu
    function riwayat(opsi, sekarang, jumlah) {
        const m = siapkan(opsi);
        const hasil = [];
        if (!m) return hasil;
        let titik = sekarang;
        let pengaman = 0;
        while (hasil.length < jumlah && pengaman++ < jumlah * (m.J * 2 + 4) + 20) {
            const x = hitung(opsi, titik, m);
            if (!x) break;
            if (x.jenis === 'lagu' && x.mulai < sekarang && x.mulai >= m.epoch && x.mulai + x.durMs <= sekarang + 1) hasil.push({ lagu: x.item, mulai: x.mulai });
            if (x.mulai <= m.epoch) break;
            titik = x.mulai - 1;
        }
        return hasil;
    }

    root.RadioJadwal = { hitung: hitung, riwayat: riwayat, siapkan: siapkan };
    if (typeof module !== 'undefined' && module.exports) module.exports = root.RadioJadwal;
})(typeof window !== 'undefined' ? window : globalThis);
