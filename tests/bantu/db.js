// Database kosong untuk satu uji. Bawaannya di memori; dengan UJI_PG berisi alamat Postgres, ujinya memakai Postgres sungguhan.
import { randomBytes } from 'node:crypto';
import { Db } from '../../server/db.js';

export async function dbUji({ url = process.env.UJI_PG } = {}) {
  if (!url) return new Db();
  const { default: pg } = await import('pg'), nama = `uji_${randomBytes(6).toString('hex')}`, c = new pg.Client({ connectionString: url }); await c.connect(); await c.query(`CREATE DATABASE ${nama}`); await c.end();
  const alamat = new URL(url); alamat.pathname = `/${nama}`; return new Db({ url: alamat.href });
}
export const akun = (db, id, name = id) => db.q('INSERT INTO users(id,email,name,seat,pass,recovery,created_at) VALUES($1,$2,$3,0,$4,$4,1)', [id, `${id}@contoh.test`, name, '']);
