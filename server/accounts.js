// Akun Sebelahan: daftar, masuk, sesi, dan pemulihan. Sandi layanan streaming tidak pernah sampai ke sini.
import { DatabaseSync } from 'node:sqlite';
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { cleanText, randomId } from './rooms.js';

const derive = promisify(scrypt);
const COST = { N: 32768, r: 8, p: 1, maxmem: 128 * 1024 * 1024 };
const DAY = 86_400_000;
const TTL = 30 * DAY;
const sha = (s) => createHash('sha256').update(s).digest('hex');

export class AccountError extends Error {
  constructor(field, message, status = 400) { super(message); Object.assign(this, { field, status }); }
}

async function hashSecret(secret) {
  const salt = randomBytes(16);
  return `${salt.toString('base64')}.${(await derive(secret, salt, 32, COST)).toString('base64')}`;
}
async function matches(secret, stored) {
  const [salt, hash] = stored.split('.').map((x) => Buffer.from(x, 'base64'));
  return timingSafeEqual(await derive(secret, salt, 32, COST), hash);
}
const DUMMY = hashSecret('tidak-dipakai');

const readEmail = (v) => {
  const email = typeof v === 'string' ? v.trim().toLowerCase() : '';
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new AccountError('email', 'Isi alamat email lengkap, misalnya nama@contoh.com.');
  return email;
};
const readPassword = (v) => {
  if (typeof v !== 'string' || v.length < 8) throw new AccountError('password', 'Pakai minimal 8 karakter.');
  if (v.length > 200) throw new AccountError('password', 'Pakai paling banyak 200 karakter.');
  return v.normalize('NFKC');
};
const readName = (v) => {
  const name = cleanText(v, 24).replace(/\s+/g, ' ');
  if (!name) throw new AccountError('name', 'Isi nama yang akan dilihat temanmu.');
  return name;
};
const plain = (v) => (typeof v === 'string' ? v.slice(0, 200).normalize('NFKC') : '');
const newRecovery = () => randomId(16).match(/.{4}/g).join('-');
const cleanCode = (v) => (typeof v === 'string' ? v.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 32) : '');

export class Accounts {
  constructor(file = ':memory:', { now = Date.now } = {}) {
    if (file !== ':memory:') mkdirSync(path.dirname(file), { recursive: true });
    this.now = now;
    this.db = new DatabaseSync(file);
    // Akun yang hanya memakai Google tidak punya sandi: `pass` dan `recovery` berisi teks kosong.
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
      CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL, seat INTEGER NOT NULL DEFAULT 0, pass TEXT NOT NULL, recovery TEXT NOT NULL, created_at INTEGER NOT NULL) STRICT;
      CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY, uid TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, kind TEXT NOT NULL, parent TEXT REFERENCES sessions(hash) ON DELETE CASCADE, expires_at INTEGER NOT NULL) STRICT;
      CREATE INDEX IF NOT EXISTS sessions_uid ON sessions(uid);`);
    if (!this.db.prepare('PRAGMA table_info(users)').all().some((c) => c.name === 'google')) this.db.exec('ALTER TABLE users ADD COLUMN google TEXT');
    this.db.exec('CREATE UNIQUE INDEX IF NOT EXISTS users_google ON users(google) WHERE google IS NOT NULL');
    const q = (sql) => this.db.prepare(sql);
    this.q = {
      add: q('INSERT INTO users(id,email,name,seat,pass,recovery,created_at) VALUES(?,?,?,?,?,?,?)'),
      byEmail: q('SELECT * FROM users WHERE email=?'), byId: q('SELECT * FROM users WHERE id=?'),
      profile: q('UPDATE users SET name=?, seat=? WHERE id=?'), secret: q('UPDATE users SET pass=?, recovery=? WHERE id=?'), remove: q('DELETE FROM users WHERE id=?'),
      byGoogle: q('SELECT * FROM users WHERE google=?'), link: q('UPDATE users SET google=? WHERE id=?'),
      open: q('INSERT INTO sessions(hash,uid,kind,parent,expires_at) VALUES(?,?,?,?,?)'),
      session: q('SELECT s.kind, s.expires_at, u.* FROM sessions s JOIN users u ON u.id=s.uid WHERE s.hash=?'),
      extend: q('UPDATE sessions SET expires_at=? WHERE hash=?'), close: q('DELETE FROM sessions WHERE hash=?'),
      closeAll: q('DELETE FROM sessions WHERE uid=?'), expire: q('DELETE FROM sessions WHERE expires_at<?'),
    };
  }
  view(u) { return { id: u.id, email: u.email, name: u.name, seat: u.seat, google: !!u.google, password: !!u.pass }; }

  async register({ email, name, password, seat } = {}) {
    const mail = readEmail(email), nick = readName(name), pass = readPassword(password);
    if (this.q.byEmail.get(mail)) throw new AccountError('email', 'Email itu sudah terdaftar. Silakan masuk.', 409);
    const recovery = newRecovery();
    const id = randomId(16);
    const [p, r] = await Promise.all([hashSecret(pass), hashSecret(cleanCode(recovery))]);
    try { this.q.add.run(id, mail, nick, Number.isInteger(seat) && seat >= 0 && seat < 6 ? seat : Math.floor(Math.random() * 6), p, r, this.now()); } catch (err) {
      if (/UNIQUE/.test(err.message)) throw new AccountError('email', 'Email itu sudah terdaftar. Silakan masuk.', 409);
      throw err;
    }
    return { user: this.view(this.q.byId.get(id)), recovery };
  }
  async check(user, password) {
    const ok = await matches(plain(password), user?.pass || await DUMMY);
    return ok && !!user?.pass;
  }
  async login({ email, password } = {}) {
    const user = this.q.byEmail.get(plain(email).trim().toLowerCase());
    if (!await this.check(user, password)) throw new AccountError('password', "Email dan kata sandinya tidak cocok.", 401);
    return this.view(user);
  }
  async recover({ email, code, password } = {}) {
    const pass = readPassword(password);
    const user = this.q.byEmail.get(plain(email).trim().toLowerCase());
    if (!await matches(cleanCode(code), user?.recovery || await DUMMY) || !user?.recovery) throw new AccountError('code', "Email dan kode pemulihannya tidak cocok.", 401);
    return { user: this.view(user), recovery: await this.setPassword(user.id, pass) };
  }
  /**
   * Masuk dengan Google. `claims` sudah diperiksa server, jadi emailnya terbukti milik pengguna.
   * Email di pendaftaran biasa tidak pernah dibuktikan. Karena itu akun lama tidak langsung digabung: sandinya diminta dulu,
   * atau dibuang bersama semua sesinya, supaya orang yang mendaftar dengan email orang lain tidak ikut masuk.
   */
  async google({ sub, email, name }, { seat, password, replace } = {}) {
    const mine = this.q.byGoogle.get(sub); if (mine) return { user: this.view(mine) };
    const mail = readEmail(email), old = this.q.byEmail.get(mail);
    if (!old) {
      const id = randomId(16), nick = cleanText(name, 24).replace(/\s+/g, ' ') || cleanText(mail.split('@')[0], 24) || 'Teman';
      this.q.add.run(id, mail, nick, Number.isInteger(seat) && seat >= 0 && seat < 6 ? seat : Math.floor(Math.random() * 6), '', '', this.now()); this.q.link.run(sub, id);
      return { user: this.view(this.q.byId.get(id)) };
    }
    if (old.google) throw new AccountError(null, 'Email itu tersambung ke akun Google lain.', 409);
    if (replace !== true) {
      if (password === undefined) throw new AccountError('link', 'Email itu sudah punya akun. Isi kata sandinya untuk menyambungkan Google.', 409);
      if (!await this.check(old, password)) throw new AccountError('password', 'Kata sandinya salah.', 401);
    } else { this.q.secret.run('', '', old.id); this.q.closeAll.run(old.id); }
    this.q.link.run(sub, old.id);
    return { user: this.view(this.q.byId.get(old.id)), replaced: replace === true };
  }
  async changePassword(uid, { old, password } = {}) {
    const pass = readPassword(password);
    if (!await this.check(this.q.byId.get(uid), old)) throw new AccountError('old', "Itu bukan kata sandimu yang sekarang.", 401);
    return this.setPassword(uid, pass);
  }
  /** Mengganti sandi selalu mengeluarkan semua perangkat dan membuat kode pemulihan baru. */
  async setPassword(uid, pass) {
    const recovery = newRecovery();
    const [p, r] = await Promise.all([hashSecret(pass), hashSecret(cleanCode(recovery))]);
    this.q.secret.run(p, r, uid); this.q.closeAll.run(uid);
    return recovery;
  }
  updateProfile(uid, { name, seat } = {}) {
    const nick = readName(name);
    this.q.profile.run(nick, Number.isInteger(seat) && seat >= 0 && seat < 6 ? seat : 0, uid);
    return this.view(this.q.byId.get(uid));
  }
  /** `sub`: akun Google yang baru saja dipilih, untuk akun tanpa sandi. */
  async remove(uid, { password } = {}, sub = null) {
    const user = this.q.byId.get(uid);
    if (sub && user?.google !== sub) throw new AccountError(null, 'Itu akun Google yang lain. Pilih yang kamu pakai untuk masuk.', 401);
    if (!sub && !await this.check(user, password)) throw new AccountError('password', "Kata sandinya salah.", 401);
    this.q.remove.run(uid);
  }

  openSession(uid) {
    const token = randomBytes(32).toString('base64url');
    this.q.open.run(sha(token), uid, 'web', null, this.now() + TTL);
    return token;
  }
  session(token) {
    if (typeof token !== 'string' || !/^[\w-]{43}$/.test(token)) return null;
    const hash = sha(token), row = this.q.session.get(hash), now = this.now();
    if (!row || row.kind !== 'web') return null;
    if (row.expires_at < now) { this.q.close.run(hash); return null; }
    if (row.expires_at - now < TTL - DAY) this.q.extend.run(now + TTL, hash);
    return this.view(row);
  }
  closeSession(token) { if (typeof token === 'string') this.q.close.run(sha(token)); }
  sweep() { this.q.expire.run(this.now()); }
  close() { this.db.close(); }
}
