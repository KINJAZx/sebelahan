import { MEREK } from '/shared/merek.js';
import { el, post } from './api.js';
import { bisaLayang, bukaJendela, bukaSiap, masukRuang, tampilSiap } from './langsung.js';
import { logo, petakLogo } from '/shared/logo/logo.js';

const daftar = document.getElementById('daftar-layanan'), siapBox = document.getElementById('siap-layanan');
const galat = document.getElementById('layanan-g'), kunci = document.getElementById('kunci');
let aktif = null, siapW = null, membuat = false;

async function buatParty(w) {
  if (!aktif || membuat) return null;
  membuat = true; galat.textContent = '';
  const tombol = siapBox.querySelector('.siap-buat');
  if (tombol) { tombol.disabled = true; tombol.textContent = 'Menyiapkan party…'; }
  const jendela = w && !w.closed ? w : (siapW && !siapW.closed ? siapW : null);
  const r = await post('/api/party', { service: aktif.id, locked: kunci.checked });
  if (r.ok) {
    siapW = null;
    if (jendela && !jendela.closed) return masukRuang(r.room, jendela), null;
    location.assign(`/room/${r.room}`);
    return null;
  }
  membuat = false;
  if (tombol) { tombol.disabled = false; tombol.textContent = 'Create Party'; }
  if (r.status === 401) { jendela?.close(); location.assign('/sign-in?next=/start'); return null; }
  galat.textContent = r.error || 'Gagal membuat party. Coba lagi.';
  return galat.textContent;
}

function tampilKartu(s) {
  aktif = s; galat.textContent = '';
  const melayangAktif = !!(siapW && !siapW.closed);
  const tombolBuat = el('button', {
    type: 'button', className: 'tombol siap-buat', textContent: 'Create Party',
    onclick: async () => {
      if (membuat) return;
      let w = siapW && !siapW.closed ? siapW : null;
      if (w) { try { w.resizeTo(360, 680); } catch { /* abaikan */ } }
      else if (bisaLayang) w = await bukaJendela({ width: 360, height: 680 });
      buatParty(w);
    },
  });
  const tombolLayang = bisaLayang && !melayangAktif ? el('button', {
    type: 'button', className: 'tombol garis', textContent: 'Tampilkan tombol melayang',
    onclick: async () => {
      const w = await bukaSiap(s, { onCreate: buatParty });
      if (w) pasangPiP(w);
    },
  }) : null;
  const merek = el('span', { className: 'siap-merek', asli: true }, el('img', { src: '/assets/ikon.svg', alt: '', width: 28, height: 28 }), el('span', { textContent: MEREK }));
  const pesan = s.account
    ? melayangAktif
      ? `Beranda ${s.name} sudah terbuka di tab baru dan tombol Create Party ${MEREK} melayang di atasnya. Masuk dulu ke akun ${s.name} kalau diminta, pilih tontonanmu, lalu tekan Create Party.`
      : `Beranda ${s.name} sudah terbuka di tab baru. Masuk dulu ke akun ${s.name} kalau diminta dan pilih tontonanmu, lalu tekan Create Party di sini.`
    : melayangAktif
      ? `Beranda ${s.name} sudah terbuka di tab baru dan tombol Create Party ${MEREK} melayang di atasnya. Pilih video yang mau ditonton, lalu tekan Create Party.`
      : `Beranda ${s.name} sudah terbuka di tab baru. Pilih video yang mau ditonton, lalu tekan Create Party di sini.`;
  siapBox.replaceChildren(
    el('div', { className: 'siap-atas' },
      el('div', { className: 'siap-logo' }, logo(s.id, { luas: 4600 })),
      el('div', {}, merek, el('h2', { textContent: `Siap nonton di ${s.name}` }), el('p', { textContent: pesan })),
    ),
    el('div', { className: 'aksi' },
      tombolBuat,
      el('a', { className: 'tombol garis', href: s.home, target: '_blank', rel: 'noopener', textContent: `Buka beranda ${s.name}` }),
      ...(s.login ? [el('a', { className: 'tombol garis', href: s.login, target: '_blank', rel: 'noopener', textContent: `Login ${s.name}` })] : []),
      ...(tombolLayang ? [tombolLayang] : []),
      el('button', { type: 'button', className: 'tombol polos', textContent: 'Ganti layanan', onclick: () => { siapW?.close(); siapW = null; aktif = null; siapBox.hidden = true; daftar.hidden = false; } }),
    ),
  );
  siapBox.hidden = false; daftar.hidden = true;
}

function pasangPiP(w) {
  siapW = w;
  w.addEventListener('pagehide', () => {
    if (siapW === w) { siapW = null; if (aktif && !membuat) tampilKartu(aktif); }
  }, { once: true });
  if (aktif) tampilKartu(aktif);
}

async function pilih(s, e) {
  if (membuat) return e.preventDefault();
  // Jangan panggil preventDefault: biarkan link <a target="_blank"> langsung membuka beranda asli layanan di tab baru.
  aktif = s;
  if (bisaLayang) {
    if (siapW && !siapW.closed) {
      tampilSiap(siapW, s, { onCreate: buatParty });
      tampilKartu(s);
    } else {
      tampilKartu(s);
      const w = await bukaSiap(s, { onCreate: buatParty });
      if (w) pasangPiP(w);
    }
  } else {
    tampilKartu(s);
  }
}

addEventListener('pageshow', () => { membuat = false; });
daftar.append(...petakLogo((s) => {
  const a = el('a', { href: s.home, target: '_blank', rel: 'noopener', onclick: (e) => pilih(s, e) },
    logo(s.id, { luas: 7200, nama: `Nonton di ${s.name}` }),
    el('span', { textContent: s.account ? 'Perlu akun' : 'Tanpa akun' }),
  );
  return el('li', {}, a);
}));
