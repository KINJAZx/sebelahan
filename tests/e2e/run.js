// Beberapa gelombang rangkaian yang tidak saling bergantung. Dalam satu gelombang semuanya berjalan bersamaan;
// dibagi supaya jumlah Chrome yang terbuka tidak membebani komputer dan mengacaukan pengukuran waktu.
import { spawn } from 'node:child_process';
import { availableParallelism, loadavg } from 'node:os';
import { fileURLToPath } from 'node:url';

const WAVES = [[['web'], ['pilih']], [['bareng'], ['kamera'], ['beranda']], [['bahasa'], ['google'], ['teman']]];
const run = ([name, ...args]) => new Promise((r) => spawn('node', [fileURLToPath(new URL(`${name}.js`, import.meta.url)), ...args], { stdio: 'inherit' }).on('exit', r));
const pick = process.argv.slice(2);
if (loadavg()[0] > availableParallelism() * 2) console.warn(`Beban komputer ${loadavg()[0].toFixed(0)} untuk ${availableParallelism()} inti. Uji kamera dan waktu bisa gagal karena lambat; ulangi saat lebih sepi.`);
let bad = 0;
for (const wave of pick.length ? [pick.map((n) => [n])] : WAVES) bad += (await Promise.all(wave.map(run))).filter(Boolean).length;
process.exit(bad ? 1 : 0);
