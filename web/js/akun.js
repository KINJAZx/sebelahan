import { el, get, post } from './api.js';
import { showRecovery, wire } from './akun-form.js';
import { pilihAkun } from './google.js';
import { SEATS, seat } from '/shared/panel/icons.js';

const { user } = await get('/api/saya');
if (!user) location.assign('/sign-in?next=/account');
else {
  document.getElementById('surel').textContent = user.email;
  document.getElementById('name').value = user.name;
  document.getElementById('duduk').append(...SEATS.map(([name], i) => el('label', {}, el('input', { type: 'radio', name: 'seat', value: String(i), checked: i === user.seat }), seat(i), el('span', { textContent: name }))));
  for (const form of document.querySelectorAll('form[data-api]')) wire(form, (r) => {
    if (r.recovery) showRecovery(form, r.recovery, '/account');
    else if (form.dataset.lanjut) location.assign(form.dataset.lanjut);
    else form.querySelector('.berhasil').textContent = 'Tersimpan. Berlaku mulai party berikutnya.';
  });
  // Akun Google tidak punya sandi: tidak ada yang perlu diganti, dan menghapus akun dibuktikan lewat Google.
  if (!user.password) {
    document.getElementById('sandi').replaceChildren(el('div', {}, el('h2', { textContent: 'Google' })), el('p', { textContent: 'Kamu masuk dengan Google, jadi tidak ada kata sandi lain yang perlu diingat.' }));
    const galat = el('p', { className: 'galat', attrs: { role: 'alert' } }), tombol = el('button', { type: 'button', className: 'tombol', textContent: 'Pastikan dengan Google dan hapus', onclick: async () => {
      galat.textContent = ''; const akun = await pilihAkun(); if (!akun) return; if (akun.error) { galat.textContent = akun.error; return; }
      tombol.disabled = true; const r = await post('/api/hapus-akun', { token: akun.token }); tombol.disabled = false; if (r.ok) location.assign('/'); else galat.textContent = r.error;
    } });
    document.querySelector('#hapus form').replaceWith(el('p', {}, 'Pilih akun Google yang kamu pakai untuk masuk, untuk memastikan.'), el('p', { className: 'aksi' }, tombol), galat);
  }
  document.getElementById('keluar').addEventListener('click', async () => { if ((await post('/api/keluar')).ok) location.assign('/'); });

  // Halaman bantu izin kamera/mikrofon first-party saat dipicu dari iframe ekstensi di Chrome/Edge/Brave/Safari.
  const izin = new URLSearchParams(location.search).get('izin');
  if (izin === 'cam' || izin === 'mic') {
    const label = izin === 'cam' ? 'kamera' : 'mikrofon';
    const kabar = el('p', { className: 'berhasil', textContent: `Menyiapkan izin ${label} untuk Sebelahan…` });
    const minta = async () => {
      kabar.textContent = `Meminta izin ${label}… pilih Izinkan di jendela browser.`;
      try {
        const s = await navigator.mediaDevices.getUserMedia(izin === 'cam' ? { video: true } : { audio: true });
        for (const tr of s.getTracks()) tr.stop();
        kabar.textContent = `Izin ${label} untuk Sebelahan sudah aktif! Kembali ke tab film dan tekan tombol ${izin === 'cam' ? 'Kamera' : 'Mic'}.`;
      } catch {
        kabar.textContent = `Browser masih menahan izin ${label}. Klik ikon di sebelah kiri kolom alamat sebelahan.com, pilih Izinkan, lalu tekan tombol di bawah.`;
      }
    };
    const kotak = el('section', { className: 'kartu' },
      el('h2', { textContent: `Izinkan ${label} untuk Sebelahan` }),
      kabar,
      el('p', { className: 'aksi' }, el('button', { type: 'button', className: 'tombol kecil', textContent: `Izinkan ${label} sekarang`, onclick: minta })),
    );
    document.querySelector('main .wadah')?.prepend(kotak);
    minta();
  }
}
