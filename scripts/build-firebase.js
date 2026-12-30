// Membundel pustaka masuk Google supaya dilayani server sendiri. Jalankan lagi hanya setelah memperbarui paket firebase.
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
const di = (p) => fileURLToPath(new URL(p, import.meta.url));
await build({ entryPoints: [di('firebase-masuk.js')], outfile: di('../web/js/vendor/firebase-masuk.js'), bundle: true, minify: true, format: 'esm', target: 'es2022', legalComments: 'eof' });
console.log('Selesai: web/js/vendor/firebase-masuk.js');
