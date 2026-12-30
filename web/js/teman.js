// Halaman Friends: permintaan, daftar teman, link teman, dan blokir.
import { el, get, post } from './api.js';
import { seat } from '/shared/panel/icons.js';

const $ = (id) => document.getElementById(id), galat = $('galat'), yakin = $('yakin'), kabar = $('link-kabar');
const STATUS = { party: 'Sedang di party', online: 'Online', offline: 'Offline' }, URUT = { party: 0, online: 0, offline: 1 };
let data = null, giliran = 0;

/** Menanyakan kepastian dengan menyebut orangnya. */
function tanya(judul, teks, tombol) {
  yakin.querySelector('h2').textContent = judul; yakin.querySelector('p').textContent = teks; yakin.querySelector('button').textContent = tombol; yakin.returnValue = ''; yakin.showModal();
  return new Promise((r) => yakin.addEventListener('close', () => r(yakin.returnValue === 'ya'), { once: true }));
}
async function lakukan(aksi, orang, tombol) {
  if (aksi === 'hapus' && !(await tanya(`Hapus ${orang.name} dari teman?`, 'Kalian tidak bisa lagi melihat siapa yang online. Kalian bisa saling menambahkan lagi nanti.', 'Hapus teman'))) return;
  if (aksi === 'blokir' && !(await tanya(`Blokir ${orang.name}?`, 'Dia tidak bisa mengundangmu, mengirim permintaan, atau ikut partymu. Dia tidak akan diberi tahu.', 'Blokir'))) return;
  galat.textContent = ''; tombol.disabled = true; giliran++;
  const r = await post('/api/teman', { aksi, id: orang.id }); tombol.disabled = false;
  if (!r.ok) { galat.textContent = r.error; return muat(); }
  gambar(r); $('content').querySelector(`#${{ terima: 'teman', tolak: 'teman', batal: 'teman', hapus: 'teman', blokir: 'blokir', 'buka-blokir': 'teman' }[aksi]} h2`).focus();
}
const baris = (orang, ket, ...aksi) => el('li', {}, seat(orang.seat), el('div', {}, el('b', { textContent: orang.name, asli: true }), ...(ket ? [ket] : [])),
  el('span', { className: 'orang-aksi' }, ...aksi.map(([kode, teks, cls = 'garis']) => el('button', { type: 'button', className: `tombol kecil ${cls}`, textContent: teks, attrs: { 'aria-label': `${teks} ${orang.name}` }, onclick: (e) => lakukan(kode, orang, e.currentTarget) }))));
function isi(id, list, buat) { $(id).querySelector('ul').replaceChildren(...list.map(buat)); if (id !== 'teman') $(id).hidden = !list.length; }
function gambar(d) {
  data = d;
  isi('masuk', d.masuk, (o) => baris(o, null, ['terima', 'Terima', ''], ['tolak', 'Tolak'], ['blokir', 'Blokir', 'polos']));
  isi('teman', [...d.teman].sort((a, b) => URUT[a.status] - URUT[b.status]), (o) => baris(o, el('span', { className: `status ${o.status}`, textContent: STATUS[o.status] }), ['hapus', 'Hapus', 'polos'], ['blokir', 'Blokir', 'polos']));
  isi('keluar', d.keluar, (o) => baris(o, null, ['batal', 'Batalkan', 'polos'])); isi('blokir', d.blokir, (o) => baris(o, null, ['buka-blokir', 'Buka blokir']));
  $('teman').querySelector('.sepi').hidden = !!d.teman.length; $('link').value = new URL(`/friend/${d.kode}`, location.origin).href;
}
async function muat() {
  const g = ++giliran, d = await get('/api/teman'); if (g !== giliran) return;
  if (d.status === 401) return location.assign('/sign-in?next=/friends');
  if (d.status !== 200) { galat.textContent = 'Daftar temanmu gagal dimuat. Periksa koneksimu, lalu muat ulang halaman ini.'; return; }
  gambar(d);
}
for (const h of $('daftar-teman').querySelectorAll('h2')) h.tabIndex = -1;
$('salin').addEventListener('click', async () => { try { await navigator.clipboard.writeText($('link').value); kabar.textContent = 'Tersalin. Kirim ke temanmu.'; } catch { $('link').select(); kabar.textContent = 'Tekan Ctrl+C atau ⌘C untuk menyalin link.'; } });
$('ganti').addEventListener('click', async (e) => {
  if (!(await tanya('Ganti link pertemananmu?', 'Link yang sekarang langsung tidak berlaku. Teman yang sudah ada tetap di daftarmu.', 'Ganti link'))) return;
  e.target.disabled = true; giliran++; const r = await post('/api/teman/link', { ganti: true }); e.target.disabled = false;
  if (r.ok) { gambar(r); kabar.textContent = 'Ini link barumu. Yang lama sudah tidak berlaku.'; } else kabar.textContent = r.error;
});
document.addEventListener('kabar', ({ detail: m }) => {
  if (m.jenis === 'teman' || m.jenis === 'ulang') return muat();
  if (m.jenis === 'status' && data) { const o = data.teman.find((x) => x.id === m.id); if (o && !$('teman').contains(document.activeElement)) { o.status = m.status; gambar(data); } else if (o) { o.status = m.status; const i = [...$('teman').querySelectorAll('li')].find((li) => li.querySelector('b').textContent === o.name)?.querySelector('.status'); if (i) { i.className = `status ${m.status}`; i.textContent = STATUS[m.status]; } } }
});
muat();
