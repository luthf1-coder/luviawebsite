// ============================================================
// Tampilan pemutar radio ala YouTube Live (pemutar buatan sendiri)
// File ini hanya mengurus tampilan & tombol. Jadwal siaran tetap
// diurus oleh script di radio.html.
// ============================================================
(function () {
    'use strict';
    const $ = id => document.getElementById(id);
    const stage = $('rd-stage'), audio = $('rd-audio'), play = $('rd-play');
    const besar = $('yt-big'), live = $('yt-live'), mute = $('yt-mute'), geser = $('rd-vol');
    const next = $('yt-next'), penuh = $('yt-full'), ket = $('rd-ket'), toast = $('yt-toast');
    if (!stage || !audio || !play) return;

    const sedangPutar = () => stage.classList.contains('is-playing');

    // ---------- PUTAR / JEDA / KEMBALI KE LIVE ----------
    besar.addEventListener('click', () => play.click());
    live.addEventListener('click', () => { if (!sedangPutar()) play.click(); });

    // ---------- KONTROL MUNCUL / SEMBUNYI ----------
    let timerSembunyi = null;
    function tampilkan() {
        stage.classList.remove('sembunyi');
        clearTimeout(timerSembunyi);
        timerSembunyi = setTimeout(() => { if (sedangPutar()) stage.classList.add('sembunyi'); }, 2800);
    }
    ['pointermove', 'pointerdown', 'focusin', 'keydown'].forEach(n => stage.addEventListener(n, tampilkan));
    stage.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse' && sedangPutar()) stage.classList.add('sembunyi'); });
    new MutationObserver(() => {
        const p = sedangPutar();
        if (stage.dataset.putar === String(p)) return;
        stage.dataset.putar = String(p);
        tampilkan();
    }).observe(stage, { attributes: true, attributeFilter: ['class'] });

    // Klik gambar = putar/jeda (mouse), klik dua kali = layar penuh. Di HP: ketuk hanya memunculkan kontrol.
    let jenisSentuh = 'mouse', timerKlik = null, tadinyaSembunyi = false;
    stage.addEventListener('pointerdown', e => { jenisSentuh = e.pointerType; tadinyaSembunyi = stage.classList.contains('sembunyi'); }, true);
    stage.addEventListener('click', e => {
        if (e.target.closest('.yt-bar, .yt-big')) return;
        if (jenisSentuh !== 'mouse') {
            if (!tadinyaSembunyi && sedangPutar()) stage.classList.add('sembunyi');
            return;
        }
        clearTimeout(timerKlik);
        if (e.detail > 1) return;
        timerKlik = setTimeout(() => play.click(), 230);
    });
    stage.addEventListener('dblclick', e => {
        if (e.target.closest('.yt-bar, .yt-big')) return;
        clearTimeout(timerKlik);
        aturLayarPenuh();
    });

    // ---------- VOLUME ----------
    const KUNCI = 'luvia_radio_vol';
    function gambarVolume() {
        const v = Number(geser.value);
        const senyap = audio.muted || v === 0;
        mute.dataset.level = senyap ? 'mati' : (v < 50 ? 'kecil' : 'besar');
        mute.setAttribute('aria-label', senyap ? 'Bunyikan' : 'Bisukan');
        mute.title = senyap ? 'Bunyikan (m)' : 'Bisukan (m)';
        geser.style.setProperty('--isi', (senyap ? 0 : v) + '%');
    }
    function pakaiVolume(simpan) {
        audio.volume = geser.value / 100;
        if (simpan) { audio.muted = false; try { localStorage.setItem(KUNCI, geser.value); } catch (e) {} }
        gambarVolume();
    }
    audio.volume = 0.5;
    if (audio.volume !== 0.5) $('rd-vol-wrap').classList.add('tanpa-geser');   // iPhone: volume hanya lewat tombol HP
    try { const s = localStorage.getItem(KUNCI); if (s !== null && s >= 0 && s <= 100) geser.value = s; } catch (e) {}
    pakaiVolume(false);
    geser.addEventListener('input', () => pakaiVolume(true));
    mute.addEventListener('click', () => {
        if (!audio.muted && Number(geser.value) === 0) { geser.value = 50; pakaiVolume(true); return; }
        audio.muted = !audio.muted;
        gambarVolume();
    });
    audio.addEventListener('volumechange', gambarVolume);

    // ---------- TOMBOL SELANJUTNYA (video rekomendasi pertama) ----------
    const videoBerikut = () => document.querySelector('#watch-recommendations-grid a.video-card[href^="watch.html"]');
    next.addEventListener('click', () => { const a = videoBerikut(); location.href = a ? a.getAttribute('href') : 'videos.html'; });
    const judulNext = () => {
        const a = videoBerikut(), h = a && a.querySelector('h3');
        next.title = h ? 'Selanjutnya: ' + h.textContent.trim() : 'Video selanjutnya';
    };
    next.addEventListener('pointerenter', judulNext);
    next.addEventListener('focus', judulNext);

    // ---------- LAYAR PENUH ----------
    const elemenPenuh = () => document.fullscreenElement || document.webkitFullscreenElement;
    function tandaiPenuh() {
        const aktif = elemenPenuh() === stage || stage.classList.contains('yt-penuh');
        penuh.classList.toggle('aktif', aktif);
        penuh.title = aktif ? 'Keluar layar penuh (f)' : 'Layar penuh (f)';
        penuh.setAttribute('aria-label', aktif ? 'Keluar layar penuh' : 'Layar penuh');
    }
    function penuhTiruan(nyala) {                       // untuk iPhone yang tidak punya layar penuh asli
        stage.classList.toggle('yt-penuh', nyala);
        document.documentElement.classList.toggle('yt-kunci', nyala);
        tandaiPenuh();
    }
    function aturLayarPenuh() {
        if (stage.classList.contains('yt-penuh')) return penuhTiruan(false);
        if (elemenPenuh()) return (document.exitFullscreen || document.webkitExitFullscreen).call(document);
        const minta = stage.requestFullscreen || stage.webkitRequestFullscreen;
        if (!minta) return penuhTiruan(true);
        const p = minta.call(stage);
        if (p && p.then) p.then(() => {
            if (screen.orientation && screen.orientation.lock) screen.orientation.lock('landscape').catch(() => {});
        }).catch(() => penuhTiruan(true));
    }
    penuh.addEventListener('click', aturLayarPenuh);
    document.addEventListener('fullscreenchange', tandaiPenuh);
    document.addEventListener('webkitfullscreenchange', tandaiPenuh);

    // ---------- TOMBOL KEYBOARD: k/spasi, m, f, panah atas/bawah ----------
    document.addEventListener('keydown', e => {
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        if (e.target.closest && e.target.closest('input:not(#rd-vol), textarea, select, [contenteditable="true"]')) return;
        const diPemutar = stage.contains(document.activeElement);
        const t = e.key.toLowerCase();
        if (t === 'k' || (t === ' ' && diPemutar && e.target.tagName !== 'BUTTON')) play.click();
        else if (t === 'm') mute.click();
        else if (t === 'f') aturLayarPenuh();
        else if (t === 'escape' && stage.classList.contains('yt-penuh')) penuhTiruan(false);
        else if ((t === 'arrowup' || t === 'arrowdown') && diPemutar) {
            geser.value = Math.max(0, Math.min(100, Number(geser.value) + (t === 'arrowup' ? 5 : -5)));
            pakaiVolume(true);
        } else return;
        e.preventDefault();
        tampilkan();
    });

    // ---------- LINGKARAN MEMUAT & PESAN PENTING ----------
    let timerToast = null;
    new MutationObserver(() => {
        const teks = ket.textContent;
        stage.classList.toggle('is-loading', sedangPutar() && /^(Memuat|Menghubungkan|Menyinkronkan|Koneksi)/.test(teks));
        const penting = /^(Koneksi|Ketuk|Lagu ini|Status siaran)/.test(teks);
        clearTimeout(timerToast);
        toast.textContent = penting ? teks : '';
        toast.classList.toggle('tampil', penting);
        if (penting) timerToast = setTimeout(() => toast.classList.remove('tampil'), 6000);
    }).observe(ket, { childList: true });
    audio.addEventListener('playing', () => stage.classList.remove('is-loading'));
})();
