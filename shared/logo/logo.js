// Logo asli tiap layanan. Asal berkasnya ada di SUMBER.md. Bentuk dan warnanya tidak diubah.
import { SERVICES, serviceById } from '../services.js';

// Rasio lebar terhadap tinggi. Semua logo tampil di petak putih.
const RUPA = { netflix: [3.70], youtube: [4.63], disney: [1.84], hotstar: [1.36], hbomax: [6.30], prime: [3.18], vidio: [2.98], viu: [2.65] };
/** Semua logo dibuat seluas `luas`, supaya yang panjang tidak tampak lebih kecil dari yang gemuk. */
export function logo(id, { luas = 4200, akar = '/shared/logo/', nama = serviceById(id).name } = {}) {
  const lebar = Math.sqrt(luas * RUPA[id][0]) * (RUPA[id][0] < 2 ? 1.12 : 1);
  return Object.assign(new Image(Math.round(lebar), Math.round(lebar / RUPA[id][0])), { src: `${akar}${id}.svg`, alt: nama, className: 'logo', draggable: false });
}
export const petakLogo = (isi) => SERVICES.map((s) => isi(s));
