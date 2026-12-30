// Masuk dengan Google. Firebase hanya membuktikan siapa penggunanya; sesinya tetap dibuat server Sebelahan.
import { el, nextPage, post } from './api.js';

const config = JSON.parse(document.querySelector('meta[name=firebase]')?.content || 'null');
// Dimuat lebih awal: jendela Google harus terbuka langsung saat tombol ditekan, kalau tidak browser memblokirnya.
const siap = config && import('./vendor/firebase-masuk.js').then((m) => m.siapkan(config)); siap?.catch(() => {});
const SEBAB = {
  'auth/popup-blocked': 'Browsermu memblokir jendela Google. Izinkan pop-up untuk situs ini, lalu coba lagi.',
  'auth/network-request-failed': 'Google tidak bisa dihubungi. Periksa koneksimu, lalu coba lagi.',
  'auth/unauthorized-domain': 'Alamat situs ini belum diizinkan untuk masuk dengan Google. Sementara ini, pakai email.',
  'auth/operation-not-allowed': 'Masuk dengan Google belum diaktifkan. Sementara ini, pakai email.',
  'auth/configuration-not-found': 'Masuk dengan Google belum diaktifkan. Sementara ini, pakai email.',
};
/** Membuka jendela Google. Menghasilkan { token, email }, { error }, atau null bila pengguna menutupnya. */
export async function pilihAkun() {
  if (!config) return { error: 'Masuk dengan Google belum disambungkan. Isi pengaturan Firebase di berkas .env, lalu mulai ulang server.' };
  try { return await (await siap)(); } catch (e) {
    if (['auth/popup-closed-by-user', 'auth/cancelled-popup-request', 'auth/user-cancelled'].includes(e.code)) return null;
    return { error: SEBAB[e.code] || 'Gagal masuk dengan Google. Coba lagi, atau pakai email.' };
  }
}

/** Email Google itu sudah punya akun bersandi. Pemiliknya membuktikan dulu, atau memilih membuang sandi lama. */
function sambungkan(bagian, token, email) {
  const galat = el('p', { className: 'galat', id: 'sambung-g' }), sandi = el('input', { id: 'sambung', type: 'password', autocomplete: 'current-password', attrs: { 'aria-describedby': 'sambung-g' } });
  const kirim = async (tombol, isi) => { tombol.disabled = true; const r = await post('/api/google', { token, ...isi }); tombol.disabled = false; if (r.ok) location.assign(nextPage()); else { galat.textContent = r.error; sandi.setAttribute('aria-invalid', String(r.field === 'password')); } };
  const tombol = el('button', { className: 'tombol', type: 'submit', textContent: 'Sambungkan Google' }), buang = el('button', { className: 'tombol garis', type: 'button', textContent: 'Hapus kata sandinya dan lanjut', onclick: () => kirim(buang, { replace: true }) });
  const kotak = el('section', { className: 'formulir' }, el('h1', { textContent: 'Sambungkan akun Google', tabIndex: -1 }),
    el('p', {}, 'Sudah ada akun dengan email ', el('b', { textContent: email, asli: true }), '. Isi kata sandinya sekali, dan seterusnya kamu bisa masuk dengan Google.'),
    el('form', { noValidate: true, onsubmit: (e) => { e.preventDefault(); if (!sandi.value) { galat.textContent = 'Isi kata sandimu.'; sandi.focus(); } else kirim(tombol, { password: sandi.value }); } }, el('div', { className: 'kolom' }, el('label', { htmlFor: 'sambung', textContent: 'Kata sandi' }), sandi, galat), tombol),
    el('details', {}, el('summary', { textContent: 'Aku tidak tahu kata sandinya' }), el('p', { textContent: 'Kata sandinya bisa dihapus saja. Akun itu akan keluar dari semua perangkat, dan seterusnya kamu masuk dengan Google.' }), el('p', { className: 'aksi' }, buang)));
  bagian.replaceWith(kotak); kotak.querySelector('h1').focus();
}

for (const kotak of document.querySelectorAll('.google')) {
  const tombol = kotak.querySelector('button'), galat = kotak.querySelector('.galat');
  tombol.addEventListener('click', async () => {
    galat.textContent = ''; const akun = await pilihAkun(); if (!akun) return;
    if (akun.error) { galat.textContent = akun.error; return; }
    const kursi = document.querySelector('#siluet input:checked'); tombol.disabled = true;
    const r = await post('/api/google', { token: akun.token, ...(kursi ? { seat: Number(kursi.value) } : {}) }); tombol.disabled = false;
    if (r.ok) location.assign(nextPage()); else if (r.field === 'link') sambungkan(kotak.closest('.formulir'), akun.token, akun.email); else galat.textContent = r.error;
  });
}
