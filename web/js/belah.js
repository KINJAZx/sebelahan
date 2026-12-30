// Jendela film di samping formulir. Siluet yang dipilih langsung duduk di sana.
import { Deret } from './jendela.js';
const root = document.getElementById('sebelah');
const teman = [3, 4, 1, 5, 2, 0];
export const deret = root && new Deret(root, [['Temanmu', 4], ['Kamu', 0]], { mulai: 31 });
export function pilih(kursi) { deret?.duduk(1, kursi, 'Kamu'); deret?.duduk(0, teman[kursi] ?? 4, 'Temanmu'); }
