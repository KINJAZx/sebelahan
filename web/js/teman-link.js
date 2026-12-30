// Link teman pribadi: memperlihatkan pemiliknya, lalu mengirim permintaan.
import { el, get, post } from './api.js';
import { garisKursi, seat } from '/shared/panel/icons.js';

const box = document.getElementById('ajakan'), kode = location.pathname.split('/').at(-1);
const [info, me] = await Promise.all([get(`/api/teman/link/${kode}`), get('/api/saya')]);
const show = (...kids) => box.replaceChildren(el('div', {}, ...kids)), p = (textContent) => el('p', { textContent }), aksi = (...k) => el('p', { className: 'aksi' }, ...k);
const duduk = (i, nama, cls = '', asli = false) => { const s = seat(i, { bg: false, di: '#FFB1C8' }); s.setAttribute('aria-hidden', 'true'); return el('div', { className: cls }, s, el('span', { textContent: nama, asli })); };

if (info.status !== 200) show(el('h1', { textContent: info.status === 404 ? 'Link pertemanan ini sudah tidak berlaku' : 'Link ini gagal dibuka' }), p(info.status === 404 ? 'Minta temanmu mengirim link yang baru.' : 'Periksa koneksimu, lalu muat ulang halaman ini.'), aksi(el('a', { className: 'tombol', href: '/friends', textContent: 'Buka daftar teman' })));
else {
  const kamu = me.user ? duduk(me.user.seat, 'Kamu', 'kamu') : duduk(0, 'Kursimu', 'kamu'); if (!me.user) kamu.firstChild.replaceChildren(...garisKursi());
  document.getElementById('yang-datang').append(duduk(info.seat, info.name, '', true), ...(info.rel === 'saya' ? [] : [kamu]));
  const lihat = el('a', { className: 'tombol garis', href: '/friends', textContent: 'Buka daftar teman' }), judul = (t) => el('h1', { textContent: t });
  const gambar = (rel) => {
    if (rel === 'saya') return show(judul('Ini link pertemananmu'), p('Kirim ke orang yang mau kamu ajak nonton.'), aksi(lihat));
    if (rel === 'friend') return show(judul(`Kamu dan ${info.name} sudah berteman`), p('Lain kali nonton, kalian bisa saling mengundang dari panel party.'), aksi(el('a', { className: 'tombol', href: '/start', textContent: 'Mulai party' }), lihat));
    if (rel === 'sent') return show(judul('Permintaan terkirim'), p(`Kalian berteman setelah ${info.name} menerimanya.`), aksi(lihat));
    if (rel === 'blocked') return show(judul(`Kamu memblokir ${info.name}`), p('Buka blokirnya di halaman Teman kalau mau menambahkannya.'), aksi(lihat));
    if (!me.user) { const next = `?next=${encodeURIComponent(location.pathname)}`; return show(judul(`${info.name} mau nonton bareng kamu`), p('Masuk untuk berteman dan saling mengundang ke party nonton.'), aksi(el('a', { className: 'tombol', href: `/sign-in${next}`, textContent: 'Masuk untuk berteman' }), el('a', { className: 'tombol garis', href: `/sign-up${next}`, textContent: 'Buat akun' }))); }
    const galat = el('p', { className: 'galat', attrs: { role: 'alert' } });
    show(judul(`${info.name} mau nonton bareng kamu`), p('Berteman supaya kalian bisa saling mengundang ke party nonton.'), aksi(el('button', { type: 'button', className: 'tombol', textContent: rel === 'incoming' ? 'Terima permintaan' : 'Tambah teman', onclick: async (e) => { const b = e.currentTarget; b.disabled = true; galat.textContent = ''; const r = await post('/api/teman/link', { kode }); b.disabled = false; if (r.ok) gambar(r.rel); else galat.textContent = r.error; } })), galat);
  };
  gambar(info.rel);
  document.addEventListener('kabar', async ({ detail }) => { if (detail.jenis === 'teman') { const x = await get(`/api/teman/link/${kode}`); if (x.status === 200) gambar(x.rel); } });
}
