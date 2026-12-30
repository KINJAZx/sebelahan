// Ikon dan gambar penonton, semuanya digambar untuk produk ini.
import { disc, node, shapes } from '../svg.js';

const ICONS = {
  mic: 'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3',
  micOff: 'M9 9v3a3 3 0 0 0 4.6 2.5M15 11V6a3 3 0 0 0-5.7-1.3M5 11a7 7 0 0 0 11 5.7M19 11a7 7 0 0 1-.6 2.8M12 18v3M4 3l16 18',
  cam: 'M4 7h9a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1zM15 11l6-3.5v9L15 13',
  camOff: 'M9 7h4a2 2 0 0 1 2 2v2l6-3.5v9l-2-1.2M14.6 16.4c-.4.4-1 .6-1.6.6H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1M4 3l16 18',
  lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3',
  unlock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 6.8-1.2',
  link: 'M10 14a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.7-5.7l-1.6 1.6M14 10a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.7 5.7l1.6-1.6',
  leave: 'M14 4H6v16h8M11 12h10M17.5 8.500 21 12l-3.500 3.500',
  ajak: 'M10 11.500a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7zM3 20c0-4 3-6 7-6s7 2 7 6M19 7v6M16 10h6',
  senyum: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM8 14.500c2 2.700 6 2.700 8 0M9 9.500v.500M15 9.500v.500',
  send: 'M4 12 20 4l-5 16-3.500-6.500z',
  close: 'M6 6l12 12M18 6 6 18',
  play: 'M8 5l11 7-11 7z',
  pause: 'M9 5v14M15 5v14',
  check: 'M5 12.5 10 17 19 7',
  globe: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3.5 9h17M3.5 15h17M12 3c-5 5.500-5 12.500 0 18M12 3c5 5.500 5 12.500 0 18',
  chat: 'M5 5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-7l-4.500 4v-4H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z',
  video: 'M4 5h16v11H4zM8 20h8M10.500 8.500v4l3.500-2z',
  full: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
};
export function icon(name) {
  return node('svg', { viewBox: '0 0 24 24', class: 'nb-icon', 'aria-hidden': 'true', fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, node('path', { d: ICONS[name] }));
}

const T = '#1E0610', B = '#4A0A1C', P = '#FFB1C8', K = '#FF5C2E', S = '#A9D0FF', L = '#F5F7FC', BIRU = '#2F62A8', ANGGUR = '#8A1D3C';
const bahu = 'M4 100C5 78 25 70 48 70s43 8 44 30z';
const leher = (kulit) => [['M39 52h18v18c0 5-4 8-9 8s-9-3-9-8z', kulit], [disc(27.500, 45, 4.500), kulit], [disc(68.500, 45, 4.500), kulit]];
/** Penonton dilihat dari belakang: [nama, warna latar, bentuk]. Urutannya sama dengan nomor `seat` di server. */
export const SEATS = [
  ['Cepol', P, [[bahu, K], ...leher('#B9744A'), [disc(48, 11, 11), T], ['M27 43c0-16 8-26 21-26s21 10 21 26c0 11-7 19-21 19s-21-8-21-19z', T], ['M39 19.500h18', K, 4], ['M48 24c-2 9-2 20 0 30M40 26c-5 8-6 17-4 26M56 26c5 8 6 17 4 26', ANGGUR, 2]]],
  ['Helm', S, [[bahu, B], ['M36 68h24l4 8H32z', L], ['M21 47c0-23 10-36 27-36s27 13 27 36l-2 13c-13 7-37 7-50 0z', K], ['M42 11.500c4-.700 8-.700 12 0l1 53c-4 .500-10 .500-14 0z', L], ['M23 56c13 6 37 6 50 0l-1.500 7.500c-12 6-35 6-47 0z', T]]],
  ['Kerudung', K, [[bahu, BIRU], ['M25 42c0-19 9-30 23-30s23 11 23 30c0 13 9 21 16 37l3 21H6l3-21c7-16 16-24 16-37z', L], ['M48 58c-4 14-16 24-24 42h13c3-14 9-27 11-42zM50 58c3 12 13 22 20 34l-3 8h-9c-1-14-5-28-8-42z', S]]],
  ['Topi', L, [[bahu, S], ...leher('#E2A878'), ['M30 42h36v11c0 6-8 10-18 10s-18-4-18-10z', T], ['M26 43c0-18 8-28 22-28s22 10 22 28z', ANGGUR], [disc(48, 14.500, 3), B], ['M48 17v14M36 21c-3 6-4 12-4 19M60 21c3 6 4 12 4 19', B, 2], ['M25 41c11-5 35-5 46 0 2 9-8 15-23 15s-25-6-23-15z', B]]],
  ['Keriting', ANGGUR, [[bahu, P], ...leher('#8C5230'), [[disc(48, 34, 22), disc(27, 35, 10), disc(30, 20, 11), disc(44, 12, 11), disc(60, 15, 11), disc(69, 28, 10), disc(69, 43, 9), disc(60, 53, 9), disc(47, 56, 9), disc(34, 53, 9), disc(26, 46, 8)].join(''), T], ['M25 27c4-15 13-22 23-22s19 7 23 22', K, 4]]],
  ['Kucing', BIRU, [['M70 93c18 2 25-13 16-26-3-5 1-9 5-7', K, 8], ['M17 100c0-24 13-36 31-36s31 12 31 36z', K], ['M25 38 24 8l19 13zM71 38 72 8 53 21z', K], ['M29 25l-.500-9 9 6zM67 25l.500-9-9 6z', P], ['M23 42c0-15 11-23 25-23s25 8 25 23-11 24-25 24-25-9-25-24z', K], ['M48 24v13M39 26v8M57 26v8M48 76v10M37 79v7M59 79v7', B, 4.500]]],
];
/** Kursi kosong: garis putus-putus berbentuk penonton. */
export const garisKursi = () => [node('path', { d: 'M5 100C6 79 26 71 48 71s42 8 43 29M48 18c-14 0-21 10-21 25s8 23 21 23 21-8 21-23-7-25-21-25z', fill: 'none', stroke: B, 'stroke-width': 2, 'stroke-dasharray': '4 5', 'stroke-linecap': 'round' })];
/** `bg: false` untuk siluet yang duduk di depan gambar lain. `di`: warna latarnya, supaya baju yang sewarna diganti. */
export function seat(i, { bg = true, di } = {}) {
  const [name, warna, asli] = SEATS[i] || SEATS[0], list = asli.map((s) => (s[0] === bahu && s[1] === di ? [bahu, S] : s));
  return node('svg', { viewBox: '0 0 96 96', class: 'nb-seat', role: 'img', 'aria-label': name }, ...(bg ? [node('rect', { x: -96, width: 288, height: 96, fill: warna })] : []), ...shapes(list));
}
