// Memindahkan akun dan teman dari database lama (data/data.db) ke yang baru. Berkas lamanya tidak diubah, dan aman dijalankan ulang.
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { Db } from '../server/db.js';

const data = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'data'), berkas = process.argv[2] || path.join(data, 'data.db');
if (!existsSync(berkas)) { console.log('Tidak ada data lama.'); process.exit(); }
const lama = new DatabaseSync(berkas, { readOnly: true }), baru = new Db({ dir: process.env.DATA_DIR || path.join(data, 'pg') }), ada = (t) => lama.prepare("SELECT 1 FROM sqlite_master WHERE name=?").get(t);
const pindah = async (tabel, kolom, ubah = (x) => x) => {
  if (!ada(tabel)) return; const punya = new Set(lama.prepare(`PRAGMA table_info(${tabel})`).all().map((c) => c.name)), k = kolom.filter((c) => punya.has(c)); let n = 0;
  for (const b of lama.prepare(`SELECT ${k} FROM ${tabel}`).all()) n += (await baru.q(`INSERT INTO ${tabel}(${k}) VALUES(${k.map((_, i) => `$${i + 1}`)}) ON CONFLICT DO NOTHING RETURNING 1`, k.map((c) => ubah(b)[c]))).length;
  console.log(`${tabel}: ${n} dipindahkan`);
};
await pindah('users', ['id', 'email', 'name', 'seat', 'pass', 'recovery', 'google', 'friend_code', 'created_at']);
await pindah('sessions', ['hash', 'uid', 'expires_at']);
await pindah('friends', ['id', 'a', 'b', 'asked_by', 'hidden', 'accepted_at', 'created_at'], (b) => ({ ...b, hidden: !!b.hidden }));
await pindah('blocks', ['id', 'uid', 'target', 'created_at']);
await baru.tutup();
