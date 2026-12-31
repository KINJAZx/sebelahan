import { el, post } from './api.js';
import { bisaLayang, bukaJendela, masukRuang } from './langsung.js';
import { logo, petakLogo } from '/shared/logo/logo.js';

const galat = document.getElementById('layanan-g'), kunci = document.getElementById('kunci'), pita = document.getElementById('pita-ekstensi');
let sibuk = false;
const adaEkstensi = () => Boolean(document.documentElement.dataset.sebelahanExt);

// Tampilkan tawaran pasang ekstensi hanya bila ekstensi belum terdeteksi di browser ini.
const cekPita = () => { if (pita) pita.hidden = adaEkstensi(); };
cekPita();
setTimeout(cekPita, 250);

async function pilih(s, petak, e) {
  if (sibuk) return e.preventDefault();
  // Saat ekstensi terpasang: langsung alihkan ke beranda asli provider (tanpa kartu perantara, tanpa halaman ruang kosong).
  if (adaEkstensi()) {
    e.preventDefault();
    location.assign(s.home);
    return;
  }
  sibuk = true; galat.textContent = ''; petak.setAttribute('aria-busy', 'true');
  // Cadangan tanpa ekstensi: YouTube di ruang party, layanan lain di tabnya + sidebar melayang bila didukung browser.
  if (s.web) e.preventDefault();
  const jendela = !s.web && bisaLayang ? bukaJendela() : null;
  const r = await post('/api/party', { service: s.id, locked: kunci.checked }), w = await jendela;
  if (r.ok) return w ? masukRuang(r.room, w) : location.assign(`/room/${r.room}`);
  w?.close(); sibuk = false; petak.removeAttribute('aria-busy'); if (r.status === 401) location.assign('/sign-in?next=/start'); else galat.textContent = r.error;
}

addEventListener('pageshow', () => { sibuk = false; cekPita(); for (const a of document.querySelectorAll('[aria-busy]')) a.removeAttribute('aria-busy'); });
document.getElementById('daftar-layanan').append(...petakLogo((s) => {
  const a = el('a', { href: s.home, target: '_blank', rel: 'noopener', onclick: (e) => pilih(s, a, e) },
    logo(s.id, { luas: 7200, nama: `Nonton di ${s.name}` }),
    el('span', { textContent: s.account ? 'Perlu akun' : 'Tanpa akun' }),
  );
  return el('li', {}, a);
}));
