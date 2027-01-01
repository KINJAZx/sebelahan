// Akun Sebelahan: daftar, masuk, sesi, dan pemulihan. Sandi layanan streaming tidak pernah sampai ke sini.
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { kembar } from './db.js';
import { cleanText, randomId } from './rooms.js';
import { Semaphore } from './security.js';

const derive = promisify(scrypt);
const COST = { N: 32768, r: 8, p: 1, maxmem: 128 * 1024 * 1024 };
const DAY = 86_400_000;
const TTL = 30 * DAY;
const TICKET_TTL = 45_000;
const MAX_SESSIONS = 12;
const sha = (s) => createHash('sha256').update(s).digest('hex');

export class AccountError extends Error {
  constructor(field, message, status = 400) { super(message); Object.assign(this, { field, status }); }
}

function makeKdf(sem) {
  const run = (secret, salt) => sem.run(() => derive(secret, salt, 32, COST)).catch((err) => {
    if (err?.code === 'OVERLOAD') throw new AccountError(null, 'Server sedang sibuk. Tunggu beberapa detik, lalu coba lagi.', 503);
    throw err;
  });
  return {
    async hash(secret) {
      const salt = randomBytes(16);
      return `${salt.toString('base64')}.${(await run(secret, salt)).toString('base64')}`;
    },
    async matches(secret, stored) {
      const [salt, hash] = stored.split('.').map((x) => Buffer.from(x, 'base64'));
      return timingSafeEqual(await run(secret, salt), hash);
    },
  };
}
const DEFAULT_SEM = new Semaphore({ max: 4, maxQueue: 16, waitMs: 5000 });
const DUMMY = makeKdf(DEFAULT_SEM).hash('tidak-dipakai');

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

const kursi = (seat) => (Number.isInteger(seat) && seat >= 0 && seat < 6 ? seat : Math.floor(Math.random() * 6));

export class Accounts {
  constructor(db, { now = Date.now, scryptSemaphore = DEFAULT_SEM } = {}) {
    this.db = db;
    this.now = now;
    this.kdf = makeKdf(scryptSemaphore);
  }
  byId(id) { return this.db.satu('SELECT * FROM users WHERE id=$1', [id]); }
  byEmail(email) { return this.db.satu('SELECT * FROM users WHERE email=$1', [email]); }
  byGoogle(sub) { return this.db.satu('SELECT * FROM users WHERE google=$1', [sub]); }
  /** Mengembalikan akun barunya, atau null bila email itu baru saja dipakai orang lain. */
  async tambah({ id = randomId(16), email, name, seat, pass = '', recovery = '', google = null }) {
    try { return await this.db.satu('INSERT INTO users(id,email,name,seat,pass,recovery,google,created_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *', [id, email, name, kursi(seat), pass, recovery, google, this.now()]); } catch (err) { if (kembar(err)) return null; throw err; }
  }
  view(u) { return { id: u.id, email: u.email, name: u.name, seat: u.seat, google: !!u.google, password: !!u.pass }; }

  async register({ email, name, password, seat } = {}) {
    const mail = readEmail(email), nick = readName(name), pass = readPassword(password);
    const terpakai = () => new AccountError('email', 'Email itu sudah terdaftar. Silakan masuk.', 409);
    if (await this.byEmail(mail)) throw terpakai();
    const recovery = newRecovery();
    const p = await this.kdf.hash(pass);
    const r = await this.kdf.hash(cleanCode(recovery));
    const user = await this.tambah({ email: mail, name: nick, seat, pass: p, recovery: r }); if (!user) throw terpakai();
    return { user: this.view(user), recovery };
  }
  async check(user, password) {
    const ok = await this.kdf.matches(plain(password), user?.pass || await DUMMY);
    return ok && !!user?.pass;
  }
  async login({ email, password } = {}) {
    const user = await this.byEmail(plain(email).trim().toLowerCase());
    if (!await this.check(user, password)) throw new AccountError('password', "Email dan kata sandinya tidak cocok.", 401);
    return this.view(user);
  }
  async recover({ email, code, password } = {}) {
    const pass = readPassword(password);
    const user = await this.byEmail(plain(email).trim().toLowerCase());
    if (!await this.kdf.matches(cleanCode(code), user?.recovery || await DUMMY) || !user?.recovery) throw new AccountError('code', "Email dan kode pemulihannya tidak cocok.", 401);
    return { user: this.view(user), recovery: await this.setPassword(user.id, pass) };
  }
  /**
   * Masuk dengan Google. `claims` sudah diperiksa server, jadi emailnya terbukti milik pengguna.
   * Email di pendaftaran biasa tidak pernah dibuktikan. Karena itu akun lama tidak langsung digabung: sandinya diminta dulu,
   * atau dibuang bersama semua sesinya, supaya orang yang mendaftar dengan email orang lain tidak ikut masuk.
   */
  async google({ sub, email, name }, { seat, password, replace } = {}) {
    const mine = await this.byGoogle(sub); if (mine) return { user: this.view(mine) };
    const mail = readEmail(email), old = await this.byEmail(mail);
    if (!old) {
      const nick = cleanText(name, 24).replace(/\s+/g, ' ') || cleanText(mail.split('@')[0], 24) || 'Teman';
      const baru = await this.tambah({ email: mail, name: nick, seat, google: sub }) || await this.byGoogle(sub);
      if (!baru) throw new AccountError(null, 'Email itu baru saja didaftarkan. Coba lagi.', 409);
      return { user: this.view(baru) };
    }
    if (old.google) throw new AccountError(null, 'Email itu tersambung ke akun Google lain.', 409);
    if (replace !== true) {
      if (password === undefined) throw new AccountError('link', 'Email itu sudah punya akun. Isi kata sandinya untuk menyambungkan Google.', 409);
      if (!await this.check(old, password)) throw new AccountError('password', 'Kata sandinya salah.', 401);
    } else await this.rahasia(old.id, '', '');
    return { user: this.view(await this.db.satu('UPDATE users SET google=$1 WHERE id=$2 RETURNING *', [sub, old.id])), replaced: replace === true };
  }
  async changePassword(uid, { old, password } = {}) {
    const pass = readPassword(password);
    if (!await this.check(await this.byId(uid), old)) throw new AccountError('old', "Itu bukan kata sandimu yang sekarang.", 401);
    return this.setPassword(uid, pass);
  }
  /** Mengganti sandi selalu mengeluarkan semua perangkat dan membuat kode pemulihan baru. */
  async setPassword(uid, pass) {
    const recovery = newRecovery();
    const p = await this.kdf.hash(pass);
    const r = await this.kdf.hash(cleanCode(recovery));
    await this.rahasia(uid, p, r); return recovery;
  }
  rahasia(uid, pass, recovery) { return this.db.tx(async (q) => { await q('UPDATE users SET pass=$1, recovery=$2 WHERE id=$3', [pass, recovery, uid]); await q('DELETE FROM sessions WHERE uid=$1', [uid]); await q('DELETE FROM ext_tickets WHERE uid=$1', [uid]); }); }
  async updateProfile(uid, { name, seat } = {}) {
    const nick = readName(name);
    return this.view(await this.db.satu('UPDATE users SET name=$1, seat=$2 WHERE id=$3 RETURNING *', [nick, Number.isInteger(seat) && seat >= 0 && seat < 6 ? seat : 0, uid]));
  }
  /** `sub`: akun Google yang baru saja dipilih, untuk akun tanpa sandi. */
  async remove(uid, { password } = {}, sub = null) {
    const user = await this.byId(uid);
    if (sub && user?.google !== sub) throw new AccountError(null, 'Itu akun Google yang lain. Pilih yang kamu pakai untuk masuk.', 401);
    if (!sub && !await this.check(user, password)) throw new AccountError('password', "Kata sandinya salah.", 401);
    await this.db.q('DELETE FROM users WHERE id=$1', [uid]);
  }

  async openSession(uid) {
    const token = randomBytes(32).toString('base64url');
    await this.db.q('INSERT INTO sessions(hash,uid,expires_at) VALUES($1,$2,$3)', [sha(token), uid, this.now() + TTL]);
    // Batasi maksimal 12 sesi aktif per akun agar spam login tidak menumpuk baris database.
    await this.db.q('DELETE FROM sessions WHERE uid=$1 AND hash NOT IN (SELECT hash FROM sessions WHERE uid=$1 ORDER BY expires_at DESC LIMIT $2)', [uid, MAX_SESSIONS]);
    return token;
  }
  async session(token) {
    if (typeof token !== 'string' || !/^[\w-]{43}$/.test(token)) return null;
    const hash = sha(token), now = this.now(), row = await this.db.satu('SELECT s.expires_at, u.* FROM sessions s JOIN users u ON u.id=s.uid WHERE s.hash=$1', [hash]);
    if (!row) return null;
    if (row.expires_at < now) { await this.closeSession(token); return null; }
    if (row.expires_at - now < TTL - DAY) await this.db.q('UPDATE sessions SET expires_at=$1 WHERE hash=$2', [now + TTL, hash]);
    return this.view(row);
  }
  async closeSession(token) { if (typeof token === 'string') await this.db.q('DELETE FROM sessions WHERE hash=$1', [sha(token)]); }
  async openExtTicket(uid) {
    const token = randomBytes(32).toString('base64url');
    await this.db.q('INSERT INTO ext_tickets(hash,uid,expires_at) VALUES($1,$2,$3)', [sha(token), uid, this.now() + TICKET_TTL]);
    return token;
  }
  async useExtTicket(token) {
    if (typeof token !== 'string' || !/^[\w-]{43}$/.test(token)) return null;
    const row = await this.db.satu('DELETE FROM ext_tickets WHERE hash=$1 AND expires_at>=$2 RETURNING uid', [sha(token), this.now()]);
    if (!row) return null;
    const user = await this.byId(row.uid);
    return user ? this.view(user) : null;
  }
  async sweep() { await this.db.q('DELETE FROM sessions WHERE expires_at<$1', [this.now()]); await this.db.q('DELETE FROM ext_tickets WHERE expires_at<$1', [this.now()]); }
}
