import { el, post } from './api.js';
import { bisaLayang, bukaJendela, masukRuang } from './langsung.js';
import { logo, petakLogo } from '/shared/logo/logo.js';

const galat = document.getElementById('layanan-g'), kunci = document.getElementById('kunci'); let sibuk = false;
async function pilih(s, petak, e) {
  if (sibuk) return e.preventDefault(); sibuk = true; galat.textContent = ''; petak.setAttribute('aria-busy', 'true');
  // YouTube diputar langsung di dalam ruang party. Layanan lain selalu membuka tab resminya langsung (tanpa layar perantara) + sidebar melayang bila didukung browser.
  if (s.web) e.preventDefault();
  const jendela = !s.web && bisaLayang ? bukaJendela() : null;
  const r = await post('/api/party', { service: s.id, locked: kunci.checked }), w = await jendela;
  if (r.ok) return w ? masukRuang(r.room, w) : location.assign(`/room/${r.room}`);
  w?.close(); sibuk = false; petak.removeAttribute('aria-busy'); if (r.status === 401) location.assign('/sign-in?next=/start'); else galat.textContent = r.error;
}
// Halaman yang dibuka lagi lewat tombol kembali harus bisa diklik lagi.
addEventListener('pageshow', () => { sibuk = false; for (const a of document.querySelectorAll('[aria-busy]')) a.removeAttribute('aria-busy'); });
document.getElementById('daftar-layanan').append(...petakLogo((s) => { const a = el('a', { href: s.home, target: '_blank', rel: 'noopener', onclick: (e) => pilih(s, a, e) }, logo(s.id, { luas: 7200, nama: `Nonton di ${s.name}` }), el('span', { textContent: s.account ? 'Perlu akun' : 'Tanpa akun' })); return el('li', {}, a); }));
