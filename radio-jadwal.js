// ============================================================
// Mesin jadwal radio (dipakai radio.html dan admin.html)
// Semua pendengar menghitung hal yang sama dari: jam server + data database.
//
// Daftar putar bekerja per PUTARAN ("kotak"):
//  - Satu putaran berisi semua lagu yang dicentang. Mode acak mengacak per putaran.
//  - Lagu yang ditambahkan di tengah putaran ditaruh di paling bawah, berurutan.
//  - Putaran berikutnya mengikutsertakan lagu baru (ikut diacak bila mode acak).
// "antrean" = titik pegangan yang ditulis halaman admin setiap daftar berubah,
// supaya lagu yang sedang diputar tidak pernah meloncat.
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
    function acak(daftar, bibit) {
        const d = daftar.slice(), r = acakBibit(bibit % 2147483647);
        for (let i = d.length - 1; i > 0; i--) {
            const j = Math.floor(r() * (i + 1));
            const x = d[i]; d[i] = d[j]; d[j] = x;
        }
        return d;
    }
    // Firebase bisa mengembalikan daftar sebagai objek, jadi dirapikan dulu
    function keDaftar(x) { return Array.isArray(x) ? x.filter(v => v != null) : Object.keys(x || {}).map(k => x[k]); }

    // opsi: { epoch, urutan, lagu:[], jeda:{aktif, mode, daftar:[]}, antrean, tutup }
    function siapkan(opsi) {
        const lagu = (opsi.lagu || []).filter(l => ms(l.dur) >= 1000 && l.rusak !== true);
        const jd = opsi.jeda || {};
        const jedaList = jd.aktif ? (jd.daftar || []).filter(j => ms(j.dur) >= 500 && j.rusak !== true) : [];
        const semua = jedaList.length > 0 && jd.mode === 'semua';
        const J = jedaList.length;
        const epoch = Number(opsi.epoch) || 0;
        const modeAcak = opsi.urutan === 'acak';
        const jedaSetelah = g => !J ? [] : (semua ? jedaList : [jedaList[((g % J) + J) % J]]);
        const urutanPutaran = c => modeAcak ? acak(lagu, Math.floor(epoch / 1000) + c * 7919) : lagu;

        const a = opsi.antrean && Number(opsi.antrean.mulai) > 0 ? opsi.antrean : null;
        const ronde = a ? Number(a.ronde) || 0 : 0;
        let g = a ? Number(a.g) || 0 : 0;
        const awal = a ? Number(a.mulai) : epoch;
        const slotPertama = [];
        if (a) {
            if (a.slot && a.slot.lagu) slotPertama.push({ lagu: a.slot.lagu, jeda: keDaftar(a.slot.jeda), g: g++ });
            const peta = {};
            lagu.forEach(l => { peta[l.id] = l; });
            keDaftar(a.sisa).forEach(id => { if (peta[id]) slotPertama.push({ lagu: peta[id], jeda: jedaSetelah(g), g: g++ }); });
        } else {
            urutanPutaran(0).forEach(l => slotPertama.push({ lagu: l, jeda: jedaSetelah(g), g: g++ }));
        }
        if (!slotPertama.length && !lagu.length) return null;

        const panjangSlot = s => ms(s.lagu.dur) + s.jeda.reduce((t, j) => t + ms(j.dur), 0);
        const L0 = slotPertama.reduce((t, s) => t + panjangSlot(s), 0);
        const N = lagu.length, gLanjut = g;
        const P = (J > 0 && !semua) ? J : 1;          // pola jeda berulang tiap P putaran
        const panjang = [];
        let S = 0;
        for (let k = 0; k < P && N; k++) {
            let total = 0;
            for (let i = 0; i < N; i++) total += ms(lagu[i].dur) + jedaSetelah(gLanjut + k * N + i).reduce((t, j) => t + ms(j.dur), 0);
            panjang.push(total); S += total;
        }
        return { a, awal, ronde, lagu, N, J, P, S, L0, panjang, gLanjut, slotPertama, jedaSetelah, urutanPutaran, panjangSlot, modeAcak };
    }

    // Memilih lagu yang disiarkan: "Semua Lagu" atau gabungan playlist yang dicentang (tanpa lagu dobel)
    function pilih(daftar, cfg) {
        if (!cfg || cfg.semuaSiar !== false) return daftar;
        const pl = cfg.playlist || {}, peta = {}, sudah = {}, hasil = [];
        daftar.forEach(l => { peta[l.id] = l; });
        Object.keys(pl).filter(k => pl[k] && pl[k].siar === true && pl[k].lagu)
            .sort((a, b) => (pl[a].urutan || 0) - (pl[b].urutan || 0) || a.localeCompare(b))
            .forEach(k => {
                const isi = pl[k].lagu;
                Object.keys(isi).sort((a, b) => isi[a] - isi[b] || a.localeCompare(b)).forEach(id => {
                    if (peta[id] && !sudah[id]) { sudah[id] = true; hasil.push(peta[id]); }
                });
            });
        return hasil;
    }

    // Mencari item yang berbunyi di dalam satu putaran, r = ms sejak awal putaran
    function cariDiPutaran(slots, r, sekarang, ronde, m) {
        let lewat = 0;
        for (let i = 0; i < slots.length; i++) {
            const s = slots[i], lamaSlot = m.panjangSlot(s);
            if (r >= lewat + lamaSlot) { lewat += lamaSlot; continue; }
            let sisaR = r - lewat;
            const item = [{ jenis: 'lagu', item: s.lagu }].concat(s.jeda.map(j => ({ jenis: 'jeda', item: j })));
            for (let x = 0; x < item.length; x++) {
                const d = ms(item[x].item.dur);
                if (sisaR < d) {
                    const mulai = sekarang - sisaR;
                    return {
                        jenis: item[x].jenis, item: item[x].item, offsetMs: sisaR, mulai: mulai, durMs: d,
                        kunci: item[x].jenis + ':' + (item[x].item.id || '') + '@' + Math.round(mulai / 1000),
                        ronde: ronde, g: s.g, slotMulai: sekarang - (r - lewat), slot: { lagu: s.lagu, jeda: s.jeda },
                        sisa: slots.slice(i + 1).map(v => v.lagu.id)
                    };
                }
                sisaR -= d;
            }
        }
        return null;
    }

    function normal(m, sekarang) {
        if (!m) return null;
        let r = Math.max(0, Math.round(sekarang) - m.awal);
        sekarang = Math.round(sekarang);
        if (r < m.L0) return cariDiPutaran(m.slotPertama, r, sekarang, m.ronde, m);
        if (!m.N || m.S <= 0) return null;
        r -= m.L0;
        const q = Math.floor(r / m.S);
        r -= q * m.S;
        let k = 0;
        while (k < m.P - 1 && r >= m.panjang[k]) { r -= m.panjang[k]; k++; }
        const ke = q * m.P + k;                        // putaran ke berapa setelah putaran pertama
        const ronde = m.ronde + 1 + ke;
        let g = m.gLanjut + ke * m.N;
        const slots = m.urutanPutaran(ronde).map(l => ({ lagu: l, jeda: m.jedaSetelah(g), g: g++ }));
        return cariDiPutaran(slots, r, sekarang, ronde, m);
    }

    // Mengembalikan item yang sedang berbunyi pada waktu `sekarang` (ms)
    function hitung(opsi, sekarang) {
        const t = opsi.tutup;
        if (t && Number(t.selesai) > 0) {              // siaran sedang ditutup
            if (sekarang >= t.selesai) return null;
            if (sekarang >= t.batas) {
                if (!t.item) return null;
                return { jenis: 'closing', item: t.item, offsetMs: sekarang - t.batas, mulai: t.batas, durMs: t.selesai - t.batas, kunci: 'closing@' + Math.round(t.batas / 1000) };
            }
        }
        return normal(siapkan(opsi), sekarang);
    }

    // Semua lagu yang diputar dalam 24 jam terakhir (tanpa jeda), terbaru lebih dulu
    function riwayat(opsi, sekarang, jumlah) {
        const m = siapkan(opsi);
        const hasil = [];
        if (!m) return hasil;
        const sejak = sekarang - 24 * 60 * 60 * 1000;
        let titik = opsi.tutup ? Math.min(sekarang, opsi.tutup.batas) : sekarang;
        const batas = titik;
        for (let n = 0; n < jumlah * (m.J + 2) + 20 && hasil.length < jumlah; n++) {
            if (titik < m.awal || titik < sejak) break;
            const x = normal(m, titik);
            if (!x) { titik -= 1000; continue; }
            if (x.jenis === 'lagu' && x.mulai >= sejak && x.mulai + x.durMs <= batas + 1) hasil.push({ lagu: x.item, mulai: x.mulai });
            titik = x.mulai - 1;
        }
        keDaftar(m.a && m.a.riwayat).forEach(v => { if (v.mulai >= sejak && hasil.length < jumlah) hasil.push({ lagu: { title: v.title, artist: v.artist }, mulai: v.mulai }); });
        return hasil;
    }

    // Hanya kolom yang diperlukan (Firebase menolak nilai undefined)
    function ringkas(x) {
        const o = {};
        ['id', 'src', 'url', 'title', 'artist', 'cover', 'link', 'sumber', 'source', 'nama', 'dur'].forEach(k => { if (x[k] !== undefined && x[k] !== null) o[k] = x[k]; });
        return o;
    }

    // Dipakai admin: membuat titik pegangan baru saat daftar/jeda/urutan berubah
    function jangkar(lama, baru, sekarang) {
        const x = normal(siapkan(lama), sekarang);
        if (!x) return null;
        const aktif = (baru.lagu || []).filter(l => ms(l.dur) >= 1000);
        const idAktif = aktif.map(l => l.id);
        const idLama = (lama.lagu || []).map(l => l.id);
         const a = lama.antrean || {};
        // lagu yang sudah diputar di putaran ini (tidak boleh masuk antrean lagi)
        const sudah = (Number(a.ronde) || 0) === x.ronde ? keDaftar(a.sudah) : [];
        idLama.concat(x.slot.lagu.id).forEach(id => { if (x.sisa.indexOf(id) === -1 && sudah.indexOf(id) === -1) sudah.push(id); });
        // lagu yang menyusul
        const susulanLama = keDaftar(a.susulan);
        let utama = x.sisa.filter(id => idAktif.indexOf(id) !== -1 && susulanLama.indexOf(id) === -1);
        let susulan = x.sisa.filter(id => idAktif.indexOf(id) !== -1 && susulanLama.indexOf(id) !== -1);
        aktif.forEach(l => {
            if (idLama.indexOf(l.id) === -1 && x.sisa.indexOf(l.id) === -1 && x.slot.lagu.id !== l.id && sudah.indexOf(l.id) === -1) susulan.push(l.id);
        });
        if (lama.urutan !== baru.urutan) {             // mode acak/urut diganti: berlaku untuk sisa putaran ini
            utama = baru.urutan === 'acak' ? acak(utama, Math.floor(sekarang / 1000)) : idAktif.filter(id => utama.indexOf(id) !== -1);
        }
        let mulai = x.slotMulai, sisa = utama.concat(susulan);
        let slot = { lagu: ringkas(x.slot.lagu), jeda: x.slot.jeda.map(ringkas) };
        if (x.jenis === 'lagu' && (baru.rusak || {})[x.slot.lagu.id]) {   // lagu yang sedang diputar rusak: lompati sekarang
            const lanjut = aktif.find(l => l.id === sisa[0]);
            mulai = Math.round(sekarang);
            sisa = sisa.slice(1);
            slot = lanjut ? { lagu: ringkas(lanjut), jeda: x.slot.jeda.map(ringkas) } : null;
        }
        return {
            mulai: mulai, ronde: x.ronde, g: x.g,
            slot: slot,
            sisa: sisa, susulan: susulan, sudah: sudah,
            riwayat: riwayat(lama, x.slotMulai, 2000).map(v => ({ title: v.lagu.title || '', artist: v.lagu.artist || '', mulai: v.mulai }))
        };
    }

    // Dipakai admin saat siaran dinyalakan
    function jangkarAwal(opsi, sekarang) {
        const o = Object.assign({}, opsi, { epoch: Math.round(sekarang), antrean: null, tutup: null });
        const x = normal(siapkan(o), o.epoch);
        if (!x) return null;
        return { mulai: o.epoch, ronde: 0, g: 0, slot: { lagu: ringkas(x.slot.lagu), jeda: x.slot.jeda.map(ringkas) }, sisa: x.sisa };
    }

    // Dipakai admin saat siaran dimatikan: selesaikan yang sedang diputar, lalu closing
    function penutup(opsi, sekarang, closing) {
        const x = normal(siapkan(opsi), sekarang);
        const batas = x ? x.mulai + x.durMs : Math.round(sekarang);
        const t = { batas: batas, selesai: batas + (closing ? ms(closing.dur) : 0) };
        if (closing) t.item = ringkas(closing);
        return t;
    }

    root.RadioJadwal = { pilih: pilih, hitung: hitung, riwayat: riwayat, siapkan: siapkan, jangkar: jangkar, jangkarAwal: jangkarAwal, penutup: penutup };
    if (typeof module !== 'undefined' && module.exports) module.exports = root.RadioJadwal;
})(typeof window !== 'undefined' ? window : globalThis);
