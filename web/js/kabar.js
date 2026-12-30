// Dimuat di semua halaman setelah masuk: undangan party dan permintaan teman muncul saat itu juga.
import { el, get, post } from './api.js';
import { seat } from '/shared/panel/icons.js';
import { serviceById } from '/shared/services.js';

const wadah = el('div', { className: 'kabar-masuk', attrs: { role: 'status', 'aria-live': 'polite' } }); document.body.append(wadah);
const kartu = new Map(), lencana = document.querySelectorAll('[data-permintaan]');
let ws = null, coba = 0, jeda = 0, pernah = false;

function hitung(n = 0) { for (const e of lencana) { e.hidden = !n; e.textContent = n > 99 ? '99+' : String(n); e.setAttribute('aria-label', `${n} permintaan teman`); } }
function tampilkan(kunci, kursi, isi, ...tombol) {
  const lama = kartu.get(kunci), k = el('div', { className: 'kabar-kartu' }, ...(kursi === null ? [] : [seat(kursi)]), el('p', {}, ...isi), el('div', { className: 'aksi' }, ...tombol));
  if (lama) lama.replaceWith(k); else wadah.append(k); kartu.set(kunci, k); while (kartu.size > 3) tutup(kartu.keys().next().value);
}
function tutup(kunci) { kartu.get(kunci)?.remove(); kartu.delete(kunci); }
const nama = (t) => el('b', { textContent: t, asli: true });
function undangan(u) {
  const kunci = `undangan ${u.room}`; if (location.pathname.endsWith(`/${u.room}`)) return;
  tampilkan(kunci, u.seat, [nama(u.name), ' mengajakmu nonton ', u.title ? nama(u.title) : `sesuatu di ${serviceById(u.service)?.name}`],
    el('a', { className: 'tombol kecil', href: `/join/${u.room}`, textContent: 'Ikut' }), el('button', { type: 'button', className: 'tombol kecil garis', textContent: 'Nanti saja', onclick: () => { tutup(kunci); post('/api/kabar', { abaikan: u.room }); } }));
}
function terima(m) {
  if (m.t !== 'kabar') return;
  if (m.jenis === 'undangan' && m.undangan) undangan(m.undangan);
  if (m.jenis === 'teman') {
    hitung(m.permintaan);
    if (m.dari && location.pathname !== '/friends') tampilkan('teman', null, [nama(m.dari), ' mau berteman'], el('a', { className: 'tombol kecil', href: '/friends', textContent: 'Lihat permintaan' }), el('button', { type: 'button', className: 'tombol kecil garis', textContent: 'Nanti saja', onclick: () => tutup('teman') }));
    if (!m.permintaan) tutup('teman');
  }
  document.dispatchEvent(new CustomEvent('kabar', { detail: m }));
}
async function muat() { const r = await get('/api/kabar'); if (r.status !== 200) return; hitung(r.permintaan); r.undangan.slice(0, 3).reverse().forEach(undangan); }
function sambung() {
  clearTimeout(jeda); if (ws && ws.readyState < 2) return;
  const ini = ws = new WebSocket(`${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/ws`);
  ini.onopen = () => { coba = 0; ini.send('{"t":"hadir"}'); muat(); if (pernah) document.dispatchEvent(new CustomEvent('kabar', { detail: { jenis: 'ulang' } })); pernah = true; };
  ini.onmessage = (e) => terima(JSON.parse(e.data));
  ini.onclose = (e) => { if (ini !== ws || e.code === 4001) return; jeda = setTimeout(sambung, Math.min(60_000, 1000 * 2 ** coba++) * (0.7 + Math.random() * 0.6)); };
}
sambung();
// Halaman yang disimpan browser tidak perlu tetap terhitung online.
addEventListener('pagehide', () => { clearTimeout(jeda); const lama = ws; ws = null; lama?.close(); });
addEventListener('pageshow', (e) => { if (e.persisted) sambung(); });
