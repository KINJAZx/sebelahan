import { el, get } from './api.js';
import { bisaLayang, bisaSamping, bukaBerdua, bukaJendela, masukRuang, titipan } from './langsung.js';
import { logo } from '/shared/logo/logo.js';
import { garisKursi, seat } from '/shared/panel/icons.js';
import { serviceById } from '/shared/services.js';

const box = document.getElementById('undangan'), id = location.pathname.split('/').at(-1);
const [info, me] = await Promise.all([get(`/api/ruang/${id}`), get('/api/saya')]);
let papan = null; const show = (...kids) => box.replaceChildren(el('div', {}, ...kids), ...(papan ? [papan] : []));
const siluet = (i, nama, cls = '') => { const s = seat(i, { bg: false, di: '#FFB1C8' }); s.setAttribute('aria-hidden', 'true'); return el('div', { className: cls }, s, el('span', { textContent: nama, asli: !!info.host && nama === info.host })); };
const kosong = () => { const e = siluet(0, 'Kursimu', 'kamu'); e.firstChild.replaceChildren(...garisKursi()); return e; };
const p = (text) => el('p', { textContent: text });

if (info.status !== 200) {
  show(el('h1', { textContent: info.status === 404 ? 'Party ini sudah berakhir' : 'Undangan ini gagal dibuka' }), p(info.status === 404 ? 'Minta link baru ke temanmu, atau mulai party sendiri.' : 'Periksa koneksimu, lalu muat ulang halaman ini.'), el('p', { className: 'aksi' }, el('a', { className: 'tombol', href: '/start', textContent: 'Mulai party' })));
} else {
  const service = serviceById(info.video.service), name = service.name;
  const head = [el('h1', { textContent: info.count && info.host ? `${info.host} menyiapkan kursi untukmu` : 'Partymu sudah siap' }),
    el('p', { className: 'film' }, info.video.title ? el('strong', { textContent: info.video.title, asli: true }) : el('strong', { textContent: info.video.videoId ? `Video ${name}` : `Nonton ${name} bareng` }), info.video.title ? el('span', { textContent: `di ${name}` }) : '')];
  papan = el('div', { className: 'undangan-logo' }, logo(service.id, { luas: 13000 }));
  // Yang sudah datang duduk berderet, dan satu tempat di sebelahnya milikmu.
  const datang = info.seats.map((s, i) => siluet(s, i ? 'Teman' : info.host));
  document.getElementById('yang-datang').append(...datang, me.user ? siluet(me.user.seat, 'Kamu', 'kamu') : kosong());
  if (!me.user) {
    const next = `?next=${encodeURIComponent(location.pathname)}`;
    show(...head, el('p', { className: 'aksi' }, el('a', { className: 'tombol', href: `/sign-in${next}`, textContent: 'Masuk untuk ikut' }), el('a', { className: 'tombol garis', href: `/sign-up${next}`, textContent: 'Buat akun' })),
      p(service.account ? `Setelah itu, kamu menonton dengan akun ${name} milikmu sendiri.` : 'Setelah itu, kamu langsung masuk ke party.'));
  } else {
    const extAda = () => Boolean(document.documentElement.dataset.sebelahanExt);
    const gabungEkstensi = (e) => {
      if (!extAda()) return false;
      e.preventDefault();
      window.postMessage({ type: 'SEBELAHAN_EXT_JOIN', reqId: Date.now(), room: id, url: info.video.url, service: service.id, title: info.video.title || '' }, location.origin);
      return true;
    };
    const samping = !service.web && bisaSamping();
    // Dengan ekstensi: langsung buka film di tab provider dengan sidebar menempel. Di Safari/Firefox komputer: jendela utama ke film + sidebar 376 px di kanan. Di Chrome/Edge: tab film + sidebar melayang PiP.
    const sekali = !service.web && bisaLayang, ikut = el('a', {
      className: 'tombol', textContent: 'Ikut party',
      ...(sekali
        ? { href: info.video.url, target: '_blank', rel: 'noopener', onclick: async (e) => { if (gabungEkstensi(e)) return; if (ikut.ariaBusy) return e.preventDefault(); ikut.ariaBusy = 'true'; masukRuang(id, await bukaJendela()); } }
        : samping
          ? { href: `/room/${id}`, onclick: (e) => { if (gabungEkstensi(e)) return; const { film, samping: sb } = bukaBerdua(info.video.url, `/room/${id}?sidebar=1`); if (film && !film.closed) titipan.film = film; if (sb && !sb.closed) sb.focus(); if (film && !film.closed) { e.preventDefault(); masukRuang(id); } } }
          : { href: `/room/${id}`, onclick: (e) => { gabungEkstensi(e); } }),
    });
    show(...head, el('p', { className: 'aksi' }, ikut),
      ...(service.account ? [p(`Kamu menonton dengan akun ${name} milikmu sendiri. ${extAda() ? `Film langsung terbuka di ${name} bersama sidebar Sebelahan.` : sekali ? `Situs ${name} terbuka di tab baru.` : samping ? `${name} terbuka di jendela ini dan sidebar Sebelahan di sisi kanan.` : 'Filmnya dibuka dari ruang party.'}`)] : []));
  }
}
