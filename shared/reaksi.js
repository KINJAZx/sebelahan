// Dua belas emotikon popcorn. Yang dikirim lewat jaringan hanya kodenya.
import { disc, node, shapes } from './svg.js';

export const REAKSI = { ngakak: 'Ngakak', kaget: 'Kaget', nangis: 'Nangis', suka: 'Suka', tepuk: 'Tepuk tangan', takut: 'Takut', senyum: 'Senyum', marah: 'Marah', bosan: 'Bosan', mikir: 'Mikir', keren: 'Keren', tidur: 'Ngantuk' };
/** Enam yang selalu tampil di panel sebagai reaksi cepat. */
export const CEPAT = Object.keys(REAKSI).slice(0, 6);
/** Memecah pesan seperti "halo :senyum:" menjadi teks dan { kode }. Yang tidak dikenal tetap menjadi teks. */
export function urai(pesan) {
  const out = [], cari = /:([a-z]+):/g; let mulai = 0, m;
  while ((m = cari.exec(pesan))) {
    if (!Object.hasOwn(REAKSI, m[1])) { cari.lastIndex = m.index + 1; continue; }
    if (m.index > mulai) out.push(pesan.slice(mulai, m.index));
    out.push({ kode: m[1] }); mulai = cari.lastIndex;
  }
  if (mulai < pesan.length) out.push(pesan.slice(mulai));
  return out;
}

const T = '#1E0610', B = '#4A0A1C', P = '#FFB1C8', K = '#FF5C2E', S = '#A9D0FF', L = '#F5F7FC', BIRU = '#5C9BEA', JAGUNG = '#FFF1CF', MENTEGA = '#FFD071', KULIT = '#D9822B';
const gumpal = (list) => list.map((c) => disc(...c)).join('');
// Biji mekar: gumpalan putih, bayangan mentega, dan kulit biji di bawahnya.
const mekar = (y = 0) => [
  ['M20 ' + (47 + y) + 'c2 11 22 11 24 0z', KULIT],
  [gumpal([[16, 40 + y, 11], [32, 43 + y, 12], [48, 40 + y, 11]]), MENTEGA],
  [gumpal([[17, 23 + y, 12], [32, 15 + y, 12], [47, 23 + y, 12], [13, 36 + y, 9.500], [51, 36 + y, 9.500], [32, 32 + y, 17]]), JAGUNG],
];
const mata = (y, r = 3.200) => [disc(23, y, r) + disc(41, y, r), T];

const GAMBAR = {
  ngakak: [-12, [...mekar(), ['M17 19l8 5-8 4M47 19l-8 5 8 4', T, 3.400], ['M18 32h28c0 11-6 17-14 17s-14-6-14-17z', B], ['M23 45c2-4 6-5 9-5s7 1 9 5c-2 3-5 4-9 4s-7-1-9-4z', K]]],
  kaget: [0, [...mekar(4), [gumpal([[8, 9, 5], [56, 7, 6], [59, 57, 4.500], [5, 55, 4]]), JAGUNG], [disc(10, 11, 2) + disc(58, 9, 2.500), MENTEGA], [disc(22, 25, 7.500) + disc(42, 25, 7.500), L], [disc(23, 26, 3.400) + disc(41, 26, 3.400), T], ['M32 37c4 0 6.500 3.500 6.500 8S36 53 32 53s-6.500-3.500-6.500-8 2.500-8 6.500-8z', B]]],
  nangis: [0, [...mekar(), ['M17 28c3 4 9 4 12 0M35 28c3 4 9 4 12 0', T, 3.400], ['M18.500 33h8V56c0 3-2 5-4 5s-4-2-4-5zM37.500 33h8V56c0 3-2 5-4 5s-4-2-4-5z', BIRU], ['M21 36v14M40 36v14', S, 2], ['M28.500 45c1-5 6-5 7 0z', B]]],
  suka: [0, [['M32 60C15 48 6 37 6 24a13 13 0 0 1 26-5 13 13 0 0 1 26 5c0 13-9 24-26 36z', KULIT], [gumpal([[18, 21, 12.500], [46, 21, 12.500], [32, 27, 13], [12, 29, 8], [52, 29, 8], [22, 38, 10], [42, 38, 10], [32, 47, 9]]), P], ['M17 25c2-5 8-5 10 0M37 25c2-5 8-5 10 0', T, 3.400], [disc(15, 33, 4) + disc(49, 33, 4), K], ['M24 34h16c0 6-3 10-8 10s-8-4-8-10z', B]]],
  tepuk: [0, [...mekar(-3), ['M18 23c2-4 8-4 10 0M36 23c2-4 8-4 10 0', T, 3.400], ['M25 29h14c0 5-3 8-7 8s-7-3-7-8z', B], ['M3 61C2 53 7 47 14 44l9-5c4-2 7 2 5 5l-4 5 5 3c2 2 1 5-1 6l-8 4c-6 2-12 1-17-1z', K], ['M61 61c1-8-4-14-11-17l-9-5c-4-2-7 2-5 5l4 5-5 3c-2 2-1 5 1 6l8 4c6 2 12 1 17-1z', K], ['M5 38l-4-4M59 38l4-4M1 47H-1M63 47h2', MENTEGA, 3]]],
  takut: [0, [[gumpal([[17, 23, 11], [32, 15, 12], [47, 23, 11], [32, 28, 14], [10, 31, 6], [54, 31, 6]]), JAGUNG], [gumpal([[24, 11, 3], [44, 17, 3]]), MENTEGA], [disc(23, 26, 6.500) + disc(41, 26, 6.500), L], [disc(24, 28, 3) + disc(40, 28, 3), T], ['M17 17l8-3M47 17l-8-3', T, 3], ['M7 35h50l-5 27H12z', L], ['M7 35h10l3 27h-8zM27 35h10l-1 27h-8zM47 35h10l-5 27h-8z', K], ['M5 33h54v5H5z', B], [disc(18, 38, 5) + disc(46, 38, 5), JAGUNG]]],
  senyum: [0, [...mekar(), mata(24, 3.600), [disc(14, 32, 4) + disc(50, 32, 4), P], ['M23 32c3 7 15 7 18 0', T, 3.400]]],
  marah: [0, [...mekar(2), ['M15 19l11 6M49 19l-11 6', T, 3.600], mata(30, 3.200), ['M25 44c3-5 11-5 14 0', T, 3.400], ['M7 13l-5-5M12 8l-2-6M57 13l5-5M52 8l2-6', K, 3.400]]],
  bosan: [0, [...mekar(), [disc(23, 27, 6.500) + disc(41, 27, 6.500), L], [disc(24, 29, 3) + disc(42, 29, 3), T], ['M15 19h16v7H15zM33 19h16v7H33z', JAGUNG], ['M16 26h14M34 26h14', T, 3], ['M25 41h14', T, 3.400]]],
  mikir: [0, [...mekar(4), [disc(22, 27, 6) + disc(40, 27, 6), L], [disc(24, 24.500, 3) + disc(42, 24.500, 3), T], ['M34 16l11-3', T, 3], ['M25 43c4-3 8-3 12-1', T, 3.400], [disc(56, 12, 4) + disc(62, 3, 2.600), S]]],
  keren: [0, [...mekar(), ['M9 19h46v5c0 8-5 12-11 12-5 0-9-4-10-10h-4c-1 6-5 10-10 10-6 0-11-4-11-12z', T], ['M15 29l5-6M39 29l5-6', S, 2.600], ['M25 42c5 4 11 2 14-2', T, 3.400]]],
  tidur: [0, [...mekar(4), ['M16 30c3 4 9 4 12 0M36 30c3 4 9 4 12 0', T, 3.400], [disc(32, 43, 4), B], ['M47 1h10l-10 11h10M60 14h6l-6 7h6', BIRU, 3]]],
};
export function reaksi(kode) {
  const [miring, list] = GAMBAR[kode];
  return node('svg', { viewBox: '-2 -2 68 68', class: 'nb-reaksi', 'aria-hidden': 'true' }, node('g', miring ? { transform: `rotate(${miring} 32 32)` } : {}, ...shapes(list)));
}
