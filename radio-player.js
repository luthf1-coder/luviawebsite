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
        timerSembunyi = setTimeout(() => { if (sedangPutar() && !stage.classList.contains('menu-buka')) stage.classList.add('sembunyi'); }, 2800);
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
    next.addEventListener('click', () => { const a = videoBerikut(); (window.luviaBuka || (u => { location.href = u; }))(a ? a.getAttribute('href') : 'videos.html'); });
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
                const penting = /^(Koneksi|Ketuk|Lagu ini|Status siaran|Kualitas)/.test(teks);
        clearTimeout(timerToast);
        toast.textContent = penting ? teks : '';
        toast.classList.toggle('tampil', penting);
        if (penting) timerToast = setTimeout(() => toast.classList.remove('tampil'), 6000);
    }).observe(ket, { childList: true });
    audio.addEventListener('playing', () => stage.classList.remove('is-loading'));
        // ---------- JUDUL DI ATAS PEMUTAR (tampil saat layar penuh) ----------
    const atasJudul = $('yt-judul'), atasLagu = $('yt-lagu');
    function segarkanAtas() {
        if (!atasJudul || !atasLagu) return;
        atasJudul.textContent = ($('rd-judul') && $('rd-judul').textContent.trim()) || 'LUVIA MUSIC STATION LIVE';
        const ada = $('rd-now') && !$('rd-now').hidden;
        const j = ada ? $('rd-now-judul').textContent.trim() : '';
        let a = ada ? $('rd-now-artis').textContent.trim() : '';
        if (/^tidak diketahui$/i.test(a)) a = '';
        const teksLagu = j ? (a ? a + ' - ' + j : j) : '';
        atasLagu.textContent = teksLagu;
        atasLagu.hidden = !teksLagu;
    }
    ['rd-judul', 'rd-now-judul', 'rd-now-artis'].forEach(id => {
        const el = $(id);
        if (el) new MutationObserver(segarkanAtas).observe(el, { childList: true, characterData: true, subtree: true });
    });
    if ($('rd-now')) new MutationObserver(segarkanAtas).observe($('rd-now'), { attributes: true, attributeFilter: ['hidden'] });
    segarkanAtas();
    // ---------- MENU KUALITAS SUARA ----------
    const tombolKual = $('yt-kual'), menuKual = $('yt-menu');
    const KUNCI_KUAL = 'luvia_radio_kual';
    const NAMA_KUAL = { asli: 'Asli', sedang: 'Sedang (64 kbps)', hemat: 'Hemat data (32 kbps)' };
    function bacaKual() {
        try { const q = localStorage.getItem(KUNCI_KUAL); return q === 'sedang' || q === 'hemat' ? q : 'asli'; } catch (e) { return 'asli'; }
    }
    if (tombolKual && menuKual) {
        const tandaiKual = () => {
            const q = bacaKual();
            menuKual.querySelectorAll('.yt-opsi').forEach(b => {
                const on = b.dataset.q === q;
                b.classList.toggle('terpilih', on);
                b.setAttribute('aria-checked', String(on));
            });
            tombolKual.dataset.q = q;
            tombolKual.title = 'Kualitas suara: ' + NAMA_KUAL[q];
        };
        const bukaMenu = buka => {
            menuKual.hidden = !buka;
            stage.classList.toggle('menu-buka', buka);
            tombolKual.setAttribute('aria-expanded', String(buka));
            if (buka) tampilkan();
        };
        tombolKual.addEventListener('click', e => { e.stopPropagation(); bukaMenu(menuKual.hidden); });
        menuKual.addEventListener('click', e => {
            e.stopPropagation();
            const b = e.target.closest('.yt-opsi');
            if (!b) return;
            try { localStorage.setItem(KUNCI_KUAL, b.dataset.q); } catch (err) {}
                        window.dispatchEvent(new Event('kualitas-ganti'));
            tandaiKual();
            bukaMenu(false);
        });
        document.addEventListener('click', e => { if (!menuKual.hidden && !e.target.closest('#yt-menu, #yt-kual')) bukaMenu(false); });
        document.addEventListener('keydown', e => { if (e.key === 'Escape' && !menuKual.hidden) bukaMenu(false); });
        tandaiKual();
    }


})();

// ============================================================
// JELAJAH SAMBIL MENDENGAR
// Saat radio berbunyi, halaman lain dibuka di dalam bingkai di atas radio.html,
// jadi audio tidak terputus.
// ============================================================
(function () {
    'use strict';
    const panggung = document.getElementById('rd-stage'), play = document.getElementById('rd-play');
    if (!panggung || !play || window.top !== window.self) return;
    let lapis = null, bingkai = null;

    const gaya = document.createElement('style');
    gaya.textContent =
        '#jl-lapis{position:fixed;inset:0;z-index:100000;display:flex;flex-direction:column;background:#0a0910}' +
        '#jl-lapis iframe{flex:1;width:100%;border:0;min-height:0}' +
        '#jl-bar{display:flex;align-items:center;gap:10px;padding:8px 12px calc(8px + env(safe-area-inset-bottom));background:#15112a;border-top:1px solid rgba(255,255,255,.14);color:#fff}' +
        '#jl-bar .jl-teks{flex:1;min-width:0;display:flex;flex-direction:column;line-height:1.3}' +
        '#jl-bar strong{font-size:.85rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
        '#jl-bar small{font-size:.68rem;font-weight:700;letter-spacing:.6px;color:#ff914d}' +
        '#jl-bar button{border:0;border-radius:999px;color:#fff;cursor:pointer;font:600 .8rem inherit;background:rgba(255,255,255,.12);height:38px;padding:0 14px}' +
        '#jl-bar #jl-play{width:38px;padding:0;display:grid;place-items:center;background:linear-gradient(45deg,#8c52ff,#ff914d)}' +
        '#jl-play svg{width:20px;height:20px;fill:currentColor}' +
        'html.jl-buka{overflow:hidden}';
    document.head.appendChild(gaya);

    const sedangPutar = () => panggung.classList.contains('is-playing');
    const halamanRadio = u => /\/radio(\.html)?$/.test(u.pathname);

    function gambarBar() {
        if (!lapis) return;
        const judul = document.getElementById('rd-now-judul').textContent || document.getElementById('rd-judul').textContent;
        lapis.querySelector('strong').textContent = judul;
        lapis.querySelector('small').textContent = panggung.classList.contains('is-online') ? 'LIVE STATION' : 'OFFLINE';
        const b = lapis.querySelector('#jl-play');
        b.setAttribute('aria-label', sedangPutar() ? 'Jeda' : 'Putar');
        b.innerHTML = sedangPutar()
            ? '<svg viewBox="0 0 24 24"><rect x="6" y="5" width="4" height="14" rx="1.3"/><rect x="14" y="5" width="4" height="14" rx="1.3"/></svg>'
            : '<svg viewBox="0 0 24 24"><path d="M8 5.6c0-.9 1-1.5 1.8-1l9.4 6.4c.7.5.7 1.5 0 2L9.8 19.4c-.8.5-1.8-.1-1.8-1z"/></svg>';
    }

    function sembunyikan() {
        if (!lapis) return;
        lapis.remove(); lapis = bingkai = null;
        document.documentElement.classList.remove('jl-buka');
    }
    function kembali() {
        const adaCatatan = history.state && history.state.jelajah;
        sembunyikan();
        if (adaCatatan) history.back();
    }

    // Dipasang di setiap halaman yang dimuat di dalam bingkai
    function siapkanIsi() {
        let doc, url;
        try { doc = bingkai.contentDocument; url = new URL(bingkai.contentWindow.location.href); } catch (e) { return; }
        if (url.href === 'about:blank') return;
        if (halamanRadio(url)) return kembali();
        doc.addEventListener('click', e => {
            const a = e.target.closest && e.target.closest('a[href]');
            if (a && new URL(a.href, url).origin !== location.origin) { a.target = '_blank'; a.rel = 'noopener'; }
        }, true);
        // Video bersuara diputar -> radio dijeda supaya tidak bertabrakan
        doc.addEventListener('play', e => { if (!e.target.muted && e.target.volume > 0 && sedangPutar()) play.click(); }, true);
    }

    function buka(href) {
        const u = new URL(href, location.href);
        if (halamanRadio(u)) return kembali();
        if (!lapis) {
            lapis = document.createElement('div');
            lapis.id = 'jl-lapis';
            lapis.innerHTML = '<iframe title="Halaman website" allow="autoplay; fullscreen; encrypted-media; picture-in-picture; clipboard-write" allowfullscreen></iframe>' +
                '<div id="jl-bar"><button type="button" id="jl-play"></button><div class="jl-teks"><small></small><strong></strong></div><button type="button" id="jl-balik">Kembali ke radio</button></div>';
            bingkai = lapis.querySelector('iframe');
            bingkai.src = u.href;
            bingkai.addEventListener('load', siapkanIsi);
            document.body.appendChild(lapis);
            document.documentElement.classList.add('jl-buka');
            lapis.querySelector('#jl-play').addEventListener('click', () => play.click());
            lapis.querySelector('#jl-balik').addEventListener('click', kembali);
            history.pushState({ jelajah: true }, '');
            gambarBar();
        } else bingkai.contentWindow.location.href = u.href;
    }

    // Dipakai tombol "selanjutnya" di pemutar
    window.luviaBuka = href => { if (sedangPutar()) buka(href); else location.href = href; };

    document.addEventListener('click', e => {
        if (!sedangPutar() || lapis || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey) return;
        const genre = e.target.closest('.card-genre-btn[onclick]');
        const m = genre && /href='([^']+)'/.exec(genre.getAttribute('onclick'));
        if (m) { e.preventDefault(); e.stopPropagation(); return buka(m[1]); }
        const a = e.target.closest('a[href]');
        if (!a || a.target === '_blank' || a.hasAttribute('download')) return;
        const mentah = a.getAttribute('href');
        if (mentah.charAt(0) === '#') return;
        const u = new URL(mentah, location.href);
        if (!/^https?:$/.test(u.protocol)) return;
        e.preventDefault();
        if (u.origin !== location.origin || /\/admin(\.html)?$/.test(u.pathname)) window.open(u.href, '_blank', 'noopener');
        else if (!halamanRadio(u)) buka(u.href);
    }, true);

    // Pencarian di navbar
    document.addEventListener('submit', e => {
        if (!sedangPutar() || e.target.id !== 'navSearchForm') return;
        e.preventDefault(); e.stopPropagation();
        const q = document.getElementById('navSearchInput').value.trim();
        if (q) buka('search.html?q=' + encodeURIComponent(q));
    }, true);

    window.addEventListener('popstate', e => { if (!(e.state && e.state.jelajah)) sembunyikan(); });
    new MutationObserver(gambarBar).observe(panggung, { attributes: true, attributeFilter: ['class'] });
    const judulLagu = document.getElementById('rd-now-judul');
    new MutationObserver(gambarBar).observe(judulLagu, { childList: true });
})();


// ===== BARU: tombol X pada kartu judul (layar penuh) =====
(function () {
    'use strict';
    const stage = document.getElementById('rd-stage'), tutup = document.getElementById('yt-tutup'), penuh = document.getElementById('yt-full');
    if (!stage || !tutup || !penuh) return;
    // ketuk kartu/X tidak boleh ikut menjeda radio atau keluar layar penuh
    const kartu = tutup.closest('.yt-kartu');
    ['click', 'dblclick'].forEach(n => kartu.addEventListener(n, e => e.stopPropagation()));
    tutup.addEventListener('click', () => stage.classList.add('judul-ditutup'));
    // keluar layar penuh = kartu judul muncul lagi pada layar penuh berikutnya
    new MutationObserver(() => {
        if (!penuh.classList.contains('aktif')) stage.classList.remove('judul-ditutup');
    }).observe(penuh, { attributes: true, attributeFilter: ['class'] });
})();
