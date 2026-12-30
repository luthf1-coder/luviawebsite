// TAB "MODE PERBAIKAN" di halaman admin
(function () {
    const menu = document.querySelector('.tab-container');
    const acuan = document.getElementById('tab-kanal');
    if (!menu || !acuan) return;

    const tombol = document.createElement('button');
    tombol.className = 'tab-btn';
    tombol.textContent = '🛠️ Mode Perbaikan';
    tombol.onclick = function () { switchTab('tab-perbaikan', tombol); };
    menu.appendChild(tombol);

    const panel = document.createElement('div');
    panel.id = 'tab-perbaikan';
    panel.className = 'panel';
    panel.innerHTML =
        '<h3 style="margin-top:0;">Mode Perbaikan</h3>' +
        '<p id="mt-status">Memuat status...</p>' +
        '<div class="admin-form-group"><label>Alasan perbaikan (boleh dikosongkan)</label>' +
        '<textarea id="mt-alasan" rows="4" placeholder="Contoh: Server sedang di-upgrade sampai jam 22.00 WIB"></textarea></div>' +
        '<button type="button" class="btn-submit-comment" id="mt-simpan">Simpan Alasan</button> ' +
        '<button type="button" class="btn-submit-comment" id="mt-saklar" disabled>...</button>';
    acuan.after(panel);

    const ref = firebase.database().ref('settings/maintenance');
    const status = panel.querySelector('#mt-status');
    const alasan = panel.querySelector('#mt-alasan');
    const saklar = panel.querySelector('#mt-saklar');
    let aktif = false, sudahIsi = false;

    ref.on('value', function (snap) {
        const d = snap.val() || {};
        aktif = d.aktif === true;
        if (!sudahIsi) { alasan.value = d.alasan || ''; sudahIsi = true; }
        status.textContent = aktif ? '🔴 AKTIF - penonton melihat halaman perbaikan' : '🟢 NONAKTIF - website normal';
        saklar.textContent = aktif ? 'Matikan Mode Perbaikan' : 'Aktifkan Mode Perbaikan';
        saklar.style.background = aktif ? '#2e7d32' : '#d32f2f';
        saklar.disabled = false;
    });

    function simpan(data, pesan) {
        ref.update(data).then(function () { alert(pesan); })
            .catch(function (e) { alert('Gagal menyimpan: ' + e.message); });
    }

    panel.querySelector('#mt-simpan').onclick = function () {
        simpan({ alasan: alasan.value.trim() }, 'Alasan disimpan.');
    };
    saklar.onclick = function () {
        const baru = !aktif;
        if (!confirm(baru ? 'Aktifkan mode perbaikan? Penonton tidak bisa membuka website.' : 'Matikan mode perbaikan?')) return;
        simpan({ aktif: baru, alasan: alasan.value.trim() }, baru ? 'Mode perbaikan AKTIF.' : 'Mode perbaikan dimatikan.');
    };
})();
