// Halaman depan. Panelnya sama dengan panel party sungguhan, hanya sambungannya diganti contoh.
import { el } from './api.js';
import { draw, H, LONG, W } from './film.js';
import { Deret } from './jendela.js';
import { wajah } from './kamera-contoh.js';
import { logo, petakLogo } from '/shared/logo/logo.js';
import { garisKursi, icon, seat } from '/shared/panel/icons.js';
import { Panel } from '/shared/panel/panel.js';
import { REAKSI } from '/shared/reaksi.js';

const $ = (id) => document.getElementById(id), calm = matchMedia('(prefers-reduced-motion: reduce)');

// --- Hero: jumlah jendela mengikuti lebar layar
const KAMAR = [['Raka', 3], ['Nisa', 2], ['Mira', 4], ['Bimo', 1], ['Mochi', 5]];
const banyak = innerWidth < 620 ? 3 : innerWidth < 960 ? 4 : 5, pertama = Math.floor((banyak - 1) / 2);
$('deret').setAttribute('aria-label', `Satu film diputar di ${['', '', '', 'tiga', 'empat', 'lima'][banyak]} rumah`);
const hero = new Deret($('deret'), KAMAR.slice(0, banyak), { mulai: 2, interaktif: true, onKabar: (t) => { $('kabar').textContent = t; } });
setTimeout(() => hero.contoh(pertama), 500);

$('petak-logo').append(...petakLogo((s) => el('li', {}, el('a', { href: '/start' }, logo(s.id, { luas: 6400, nama: `Mulai party di ${s.name}` })))));
new Deret($('deret-datang'), [['Maya', 0], ['Nisa', 2], ['Raka', 3]], { mulai: 4, adegan: 0, fokus: 0.34 });
for (const e of document.querySelectorAll('[data-kursi]')) e.append(seat(Number(e.dataset.kursi)));

// --- Kanvas film tunggal: satu adegan sesuai judulnya, digambar setajam layar dan hanya saat terlihat
const layar = [];
function pasang(id, adegan, mulai, pusat) {
  const canvas = $(id), c = canvas.getContext('2d'), o = { pos: mulai, at: performance.now(), playing: !calm.matches, seen: false, dirty: true };
  o.now = () => o.pos + (o.playing ? (performance.now() - o.at) / 1000 : 0);
  o.set = (on) => { o.pos = o.now(); o.at = performance.now(); o.playing = on; o.dirty = true; };
  o.paint = () => { const s = Math.max(canvas.width / W, canvas.height / H), x = Math.min(0, Math.max(canvas.width - W * s, canvas.width / 2 - pusat * s)); c.setTransform(s, 0, 0, s, x, (canvas.height - H * s) / 2); draw(c, o.now(), adegan); };
  new ResizeObserver(() => { const dpr = Math.min(2, devicePixelRatio || 1); canvas.width = Math.round(canvas.clientWidth * dpr); canvas.height = Math.round(canvas.clientHeight * dpr); o.paint(); }).observe(canvas);
  new IntersectionObserver(([e]) => { o.seen = e.isIntersecting; }).observe(canvas); layar.push(o); return o;
}
pasang('film-buka', 0, 4, 500); const film = pasang('film-coba', 1, 4, 850);
let lukis = 0;
(function loop(ts = 0) { requestAnimationFrame(loop); if (document.hidden) return; const giliran = ts - lukis >= 32; if (giliran) lukis = ts; for (const o of layar) if (o.seen && (o.dirty || (o.playing && giliran))) { o.dirty = false; o.paint(); } })();

// --- Panel yang bisa dicoba
const ORANG = [['Kamu', 0, { host: true }], ['Nisa', 2, { cam: true }], ['Raka', 3, { mic: true }], ['Mochi', 5, {}]].map(([name, s, o], i) => ({ id: `p${i}`, name, seat: s, online: true, host: false, cam: false, mic: false, ad: false, buffering: false, ...o }));
const JAWAB = [['p2', 'JANGAN buka pintu itu'], ['p1', 'nontonnya sambil ngintip'], ['p2', 'tuh kan'], ['p1', 'cuma mochi yang santai di sini'], ['p2', 'habis ini yang lucu dong']];
const demo = new Panel({ root: $('contoh'), server: location.origin, teman: false }); let giliran = 0;
const kirim = (id, text) => demo.receive({ t: 'chat', entry: { id: `${Date.now()}${id}`, from: id, name: ORANG[+id[1]].name, seat: ORANG[+id[1]].seat, text } });
function duduk() {
  demo.ended = false;
  demo.mesh = { cam: false, mic: false, local: null, reset() {}, setMember() {}, close() { this.cam = this.mic = false; this.local = null; }, async toggle(kind, on) { this[kind] = on; if (kind === 'cam') this.local = on ? wajah(0) : null; demo.paintTools(); demo.paintTile('p0'); } };
  demo.paintState('online');
  demo.receive({ t: 'joined', you: 'p0', room: 'contoh', locked: false, members: ORANG, video: { service: 'netflix', title: 'Rumah di Ujung Bukit' }, playback: {}, chat: [{ system: true, text: 'Nisa, Raka, dan Mochi bergabung' }] });
  kirim('p2', 'jangan spoiler ya'); kirim('p1', 'popcornnya di siapa?'); demo.attachStream('p1', wajah(2));
}
demo.send = (m) => {
  if (m.t === 'react') { demo.receive({ t: 'react', from: 'p0', kode: m.kode }); setTimeout(() => demo.receive({ t: 'react', from: giliran++ % 2 ? 'p1' : 'p2', kode: m.kode }), 550); }
  if (m.t === 'lock') demo.receive(m);
  if (m.t !== 'chat') return;
  kirim('p0', m.text); const [id, text] = JAWAB[giliran++ % JAWAB.length];
  setTimeout(() => demo.receive({ t: 'typing', from: id, on: true }), 500); setTimeout(() => kirim(id, text), 2000);
};
demo.copyInvite = () => demo.tell('Di party sungguhan, ini menyalin link undanganmu.');
demo.leave = () => { demo.mesh.close(); demo.showCover('Kamu keluar dari party', 'Partynya masih berjalan tanpa kamu.', 'Duduk lagi', duduk); };
demo.on('react', ({ kode }) => { $('coba-film').dataset.reaksi = REAKSI[kode]; });
duduk();
const tanda = $('tanda'), atur = () => { tanda.replaceChildren(icon(film.playing ? 'pause' : 'play')); tanda.hidden = film.playing; $('coba-film').setAttribute('aria-label', film.playing ? 'Jeda film contoh' : 'Putar film contoh'); };
$('coba-film').addEventListener('click', () => { film.set(!film.playing); atur(); }); atur();

// --- Penutup: satu kursi masih kosong
const siluet = (i, cls = '') => { const s = seat(i, { bg: false, di: '#FFB1C8' }); s.removeAttribute('role'); return el('span', { className: cls }, s); };
const kosong = siluet(0, 'kosong'); kosong.firstChild.replaceChildren(...garisKursi());
$('bangku').append(siluet(2), siluet(1), kosong, siluet(4), siluet(0), siluet(5));
