// Satu database Postgres untuk semua data. Di internet memakai DATABASE_URL, di komputer sendiri memakai Postgres kecil di dalam Node (PGlite).
import { mkdirSync } from 'node:fs';

// Waktu disimpan sebagai angka milidetik. Akun yang hanya memakai Google tidak punya sandi: `pass` dan `recovery` berisi teks kosong.
const SKEMA = `
CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL, seat INT NOT NULL DEFAULT 0, pass TEXT NOT NULL, recovery TEXT NOT NULL,
  google TEXT UNIQUE, friend_code TEXT UNIQUE, created_at FLOAT8 NOT NULL);
CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY, uid TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires_at FLOAT8 NOT NULL);
CREATE INDEX IF NOT EXISTS sessions_uid ON sessions(uid);
CREATE TABLE IF NOT EXISTS friends(id TEXT PRIMARY KEY, a TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, b TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  asked_by TEXT NOT NULL, hidden BOOL NOT NULL DEFAULT FALSE, accepted_at FLOAT8, created_at FLOAT8 NOT NULL, UNIQUE(a,b), CHECK(a <> b));
CREATE INDEX IF NOT EXISTS friends_b ON friends(b);
CREATE TABLE IF NOT EXISTS blocks(id TEXT NOT NULL UNIQUE, uid TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, target TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at FLOAT8 NOT NULL, PRIMARY KEY(uid,target));
CREATE INDEX IF NOT EXISTS blocks_target ON blocks(target);
CREATE TABLE IF NOT EXISTS ruang(id TEXT PRIMARY KEY, isi TEXT NOT NULL, pemandu TEXT, bangun FLOAT8);
CREATE INDEX IF NOT EXISTS ruang_bangun ON ruang(bangun);
CREATE INDEX IF NOT EXISTS ruang_pemandu ON ruang(pemandu);
CREATE TABLE IF NOT EXISTS mesin(id TEXT PRIMARY KEY, at FLOAT8 NOT NULL);
CREATE TABLE IF NOT EXISTS sambungan(conn TEXT PRIMARY KEY, mesin TEXT NOT NULL, uid TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, ruang TEXT);
CREATE INDEX IF NOT EXISTS sambungan_uid ON sambungan(uid);
CREATE TABLE IF NOT EXISTS hadir(uid TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, status TEXT NOT NULL, turun FLOAT8);
CREATE INDEX IF NOT EXISTS hadir_turun ON hadir(turun);
CREATE TABLE IF NOT EXISTS undangan(uid TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, ruang TEXT NOT NULL REFERENCES ruang(id) ON DELETE CASCADE, dari TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL, seat INT NOT NULL, at FLOAT8 NOT NULL, baru BOOL NOT NULL, PRIMARY KEY(uid,ruang));
CREATE TABLE IF NOT EXISTS kiriman(id TEXT PRIMARY KEY, isi TEXT NOT NULL, at FLOAT8 NOT NULL);
CREATE TABLE IF NOT EXISTS ext_tickets(hash TEXT PRIMARY KEY, uid TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires_at FLOAT8 NOT NULL);
CREATE INDEX IF NOT EXISTS ext_tickets_exp ON ext_tickets(expires_at);
CREATE TABLE IF NOT EXISTS rate_limits(key TEXT PRIMARY KEY, count INT NOT NULL, reset_at FLOAT8 NOT NULL);
CREATE INDEX IF NOT EXISTS rate_limits_exp ON rate_limits(reset_at);`;
const KANAL = 'sebelahan';

export const kembar = (err) => err?.code === '23505'; // melanggar UNIQUE
export const hilang = (err) => err?.code === '23503'; // akunnya baru saja dihapus

const cleanPgUrl = (u) => (typeof u === 'string' ? u.replace(/([?&]sslmode=)(prefer|require|verify-ca)(?=&|$)/i, '$1verify-full') : u);

export class Db {
  /** `url`: Postgres sungguhan. `dir`: folder PGlite; tanpa keduanya, data hanya hidup di memori. */
  constructor({ url, langsung = url, dir, vercel } = {}) { Object.assign(this, { url: cleanPgUrl(url), langsung: cleanPgUrl(langsung), dir, vercel }); }
  siap() { return this.membuka ||= (this.url ? this.bukaPg() : this.bukaLite()).catch((err) => { this.membuka = null; throw err; }); }

  async bukaLite() {
    const { PGlite } = await import('@electric-sql/pglite');
    if (this.dir) mkdirSync(this.dir, { recursive: true });
    this.lite = new PGlite(this.dir); await this.lite.exec(SKEMA);
  }
  async bukaPg() {
    const { default: pg } = await import('pg'); this.pg = pg;
    this.pool = new pg.Pool({ connectionString: this.url, max: 8, idleTimeoutMillis: 5000, connectionTimeoutMillis: 10_000, query_timeout: 12_000, statement_timeout: 8000 });
    this.pool.on('error', () => {}); // sambungan yang menganggur boleh putus; berikutnya dibuka lagi
    if (this.vercel) (await import('@vercel/functions')).attachDatabasePool(this.pool);
    if ((await this.pool.query("SELECT to_regclass('rate_limits') AS ada")).rows[0].ada) return;
    const c = await this.pool.connect();
    // Beberapa mesin bisa menyala bersamaan: tabelnya dibuat oleh satu mesin saja.
    try { await c.query('BEGIN'); await c.query('SELECT pg_advisory_xact_lock(7352)'); await c.query(SKEMA); await c.query('COMMIT'); } catch (err) { await c.query('ROLLBACK').catch(() => {}); throw err; } finally { c.release(); }
  }

  async q(sql, isi = []) { await this.siap(); return (await (this.lite || this.pool).query(sql, isi)).rows; }
  async satu(sql, isi) { return (await this.q(sql, isi))[0]; }
  /** Semua perintah di dalam `fn` berhasil bersama atau batal bersama. */
  async tx(fn) {
    await this.siap();
    if (this.lite) return this.lite.transaction((t) => fn(async (sql, isi = []) => (await t.query(sql, isi)).rows));
    const c = await this.pool.connect(); let rusak;
    try {
      await c.query('BEGIN'); const hasil = await fn(async (sql, isi = []) => (await c.query(sql, isi)).rows); await c.query('COMMIT'); return hasil;
    } catch (err) { await c.query('ROLLBACK').catch((e) => { rusak = e; }); throw err; } finally { c.release(rusak); }
  }

  /** Mendengarkan pesan antarmesin. `putus` dipanggil bila salurannya mati, karena pesan bisa saja terlewat. */
  async dengar(terima, putus) {
    await this.siap();
    if (this.lite) { const berhenti = await this.lite.listen(KANAL, terima); return { cek: async () => {}, tutup: () => berhenti().catch(() => {}) }; }
    const c = new this.pg.Client({ connectionString: this.langsung, connectionTimeoutMillis: 10_000, query_timeout: 5000, keepAlive: true }); let mati = false;
    const habis = () => { if (mati) return; mati = true; c.end().catch(() => {}); putus(); };
    c.on('error', habis); c.on('end', habis); c.on('notification', (n) => terima(n.payload));
    try { await c.connect(); await c.query(`LISTEN ${KANAL}`); } catch (err) { mati = true; c.end().catch(() => {}); throw err; }
    return { cek: () => c.query('SELECT 1').catch(habis), tutup: () => { mati = true; return c.end().catch(() => {}); } };
  }
  umumkan(isi, q = (sql, x) => this.q(sql, x)) { return q('SELECT pg_notify($1,$2)', [KANAL, isi]); }
  async tutup() { if (!this.membuka || this.ditutup) return; this.ditutup = true; await this.membuka.catch(() => {}); await (this.lite?.close() ?? this.pool?.end()); }
}
