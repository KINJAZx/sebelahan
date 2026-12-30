// Masuk dengan Google: pemeriksaan token, akun baru, dan penyambungan ke akun lama.
import assert from 'node:assert/strict';
import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { after, before, test } from 'node:test';
import { createApp } from '../../server/index.js';
import { Accounts } from '../../server/accounts.js';
import { firebaseConfig, pemeriksaGoogle } from '../../server/google.js';
import { ambil, KUNCI, PROYEK, token } from '../bantu/token-google.js';

const PASS = randomBytes(12).toString('base64url'), ENV = { FIREBASE_PROJECT_ID: PROYEK, FIREBASE_API_KEY: 'kunci-uji' };
let app, base;
before(async () => { app = createApp({ env: ENV, google: pemeriksaGoogle(PROYEK, { ambil }) }); await new Promise((r) => app.server.listen(0, r)); base = `http://localhost:${app.server.address().port}`; });
after(() => app.stop());

const call = async (p, body, { cookie, origin = base } = {}) => { const r = await fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json', origin, ...(cookie ? { cookie } : {}) }, body: JSON.stringify(body) }); return { status: r.status, cookie: (r.headers.get('set-cookie') || '').split(';')[0], ...(await r.json()) }; };

test('token yang sah diterima, semua yang janggal ditolak', async () => {
  const cek = pemeriksaGoogle(PROYEK, { ambil }), t = Math.floor(Date.now() / 1000);
  assert.deepEqual(await cek(token()), { sub: 'g-1', email: 'ayu@gmail.test', name: 'Ayu Lestari' });
  const asing = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey, sah = token();
  const buruk = {
    'tanda tangan orang lain': token({ kunci: asing }), 'isi diubah': sah.split('.').map((b, i) => (i === 1 ? token({ email: 'lain@gmail.test' }).split('.')[1] : b)).join('.'), 'proyek lain': token({ aud: 'proyek-lain' }), 'penerbit lain': token({ iss: 'https://evil.example' }),
    kedaluwarsa: token({ exp: t - 1 }), 'terlalu lama': token({ auth_time: t - 3600 }), 'dari masa depan': token({ iat: t + 3600 }), 'email belum terbukti': token({ email_verified: false }), 'tanpa email': token({ email: '' }),
    'bukan Google': token({ firebase: { identities: { email: ['a@b.c'] }, sign_in_provider: 'password' } }), 'tanpa tanda tangan': token({ kepala: { alg: 'none' } }), 'kunci tak dikenal': token({ kepala: { kid: 'x' } }), kosong: '', angka: 5, sampah: 'a.b.c', 'null': 'bnVsbA.bnVsbA.x',
  };
  for (const [nama, v] of Object.entries(buruk)) await assert.rejects(cek(v), (e) => e.status === 401, nama);
});
test('kunci Google disimpan, diambil ulang saat berganti, dan tidak bisa dipakai membanjiri Google', async () => {
  let n = 0, jam = Date.now(), kid = 'lama'; const cek = pemeriksaGoogle(PROYEK, { now: () => jam, ambil: async () => { n++; return { keys: [{ ...KUNCI, kid }], umur: 3600 }; } }), pakai = (k) => token({ kepala: { kid: k } });
  await cek(pakai('lama')); await cek(pakai('lama')); assert.equal(n, 1);
  for (let i = 0; i < 5; i++) await assert.rejects(cek(pakai('ngawur'))); assert.equal(n, 1);
  kid = 'baru'; jam += 61_000; await cek(pakai('baru')); assert.equal(n, 2);
});
test('isian Firebase: kosong berarti mati, salah tempel ditolak', () => {
  assert.equal(firebaseConfig({}), null); assert.equal(firebaseConfig({ FIREBASE_PROJECT_ID: 'a' }), null); assert.equal(firebaseConfig(ENV).authDomain, `${PROYEK}.firebaseapp.com`);
  for (const FIREBASE_AUTH_DOMAIN of ['https://x.firebaseapp.com', "x.com; script-src *"]) assert.throws(() => firebaseConfig({ ...ENV, FIREBASE_AUTH_DOMAIN }), /tidak dikenali/);
});
test('orang baru langsung punya akun, dan kembali ke akun yang sama', async () => {
  const a = await call('/api/google', { token: token({ sub: 'baru', email: 'Baru@Gmail.test', name: 'Nama Yang Sangat Panjang Sekali Untuk Panel' }), seat: 4 });
  assert.equal(a.status, 200); assert.equal(a.user.email, 'baru@gmail.test'); assert.equal(a.user.seat, 4); assert.ok(a.user.name.length <= 24); assert.deepEqual([a.user.google, a.user.password], [true, false]); assert.match(a.cookie, /^sesi=[\w-]{43}$/);
  const b = await call('/api/google', { token: token({ sub: 'baru', email: 'ganti@gmail.test' }) }); assert.equal(b.user.id, a.user.id, 'tetap akun yang sama walau emailnya berganti');
  for (const password of ['', undefined, PASS]) await assert.rejects(app.accounts.login({ email: 'baru@gmail.test', password }), /tidak cocok/); for (const code of ['', 'abcd']) await assert.rejects(app.accounts.recover({ email: 'baru@gmail.test', code, password: PASS }), /tidak cocok/);
  await assert.rejects(app.accounts.changePassword(a.user.id, { old: '', password: PASS })); await assert.rejects(app.accounts.remove(a.user.id, { password: '' }));
});
test('email yang sudah punya sandi tidak digabung diam-diam', async () => {
  const { user, recovery } = await app.accounts.register({ email: 'lama@gmail.test', name: 'Lama', password: PASS }), t = token({ sub: 'lama', email: 'lama@gmail.test' });
  const a = await call('/api/google', { token: t }); assert.deepEqual([a.status, a.field, a.cookie], [409, 'link', '']);
  const b = await call('/api/google', { token: t, password: 'salah-sekali' }); assert.deepEqual([b.status, b.field], [401, 'password']); assert.equal(app.accounts.q.byId.get(user.id).google, null);
  const c = await call('/api/google', { token: t, password: PASS }); assert.equal(c.user.id, user.id); assert.deepEqual([c.user.google, c.user.password], [true, true]); await app.accounts.login({ email: 'lama@gmail.test', password: PASS });
  assert.equal((await call('/api/google', { token: token({ sub: 'akun-lain', email: 'lama@gmail.test' }), replace: true })).status, 409, 'akun yang sudah tersambung tidak bisa direbut'); assert.ok(recovery);
});
test('membuang sandi lama mengeluarkan siapa pun yang memakainya', async () => {
  const { user, recovery } = await app.accounts.register({ email: 'direbut@gmail.test', name: 'Penyusup', password: PASS }), penyusup = app.accounts.openSession(user.id);
  const r = await call('/api/google', { token: token({ sub: 'pemilik', email: 'direbut@gmail.test' }), replace: true }); assert.equal(r.status, 200); assert.equal(r.user.password, false);
  assert.equal(app.accounts.session(penyusup), null); assert.ok(app.accounts.session(r.cookie.slice(5))); await assert.rejects(app.accounts.login({ email: 'direbut@gmail.test', password: PASS })); await assert.rejects(app.accounts.recover({ email: 'direbut@gmail.test', code: recovery, password: PASS }));
});
test('hapus akun Google hanya dengan akun Google yang sama', async () => {
  const a = await call('/api/google', { token: token({ sub: 'hapus', email: 'hapus@gmail.test' }) });
  assert.equal((await call('/api/hapus-akun', { token: token({ sub: 'lain' }) }, a)).status, 401); assert.equal((await call('/api/hapus-akun', { password: '' }, a)).status, 401); assert.equal((await call('/api/hapus-akun', { token: 'x.y.z' }, a)).status, 401);
  assert.equal((await call('/api/hapus-akun', { token: token({ sub: 'hapus' }) }, a)).status, 200); assert.equal(app.accounts.q.byGoogle.get('hapus'), undefined);
});
test('permintaan dari situs lain ditolak, CSP dilonggarkan hanya di halaman akun', async () => {
  assert.equal((await call('/api/google', { token: token() }, { origin: 'https://evil.example' })).status, 403);
  const csp = async (p) => (await fetch(base + p)).headers.get('content-security-policy'); assert.match(await csp('/sign-in'), /script-src [^;]*apis\.google\.com/); assert.match(await csp('/sign-in'), new RegExp(`frame-src [^;]*https://${PROYEK}\\.firebaseapp\\.com`));
  for (const p of ['/', '/help', '/privacy']) assert.doesNotMatch(await csp(p), /apis\.google|firebaseapp/, p);
  const html = await (await fetch(`${base}/sign-in`)).text(); assert.match(html, /Lanjut dengan Google/); assert.doesNotMatch(html, /<!--(google|firebase)-->/); assert.match(html, /name="firebase" content="\{&quot;apiKey/);
});
test('tanpa isian Firebase: tombol hilang di situs terbit, penjelasan di komputer sendiri', async () => {
  for (const [env, ada] of [[{}, true], [{ PUBLIC_URL: 'https://contoh.test' }, false]]) {
    const x = createApp({ env }); await new Promise((r) => x.server.listen(0, r)); const o = `http://localhost:${x.server.address().port}`, r = await fetch(`${o}/sign-in`), html = await r.text();
    assert.equal(html.includes('Lanjut dengan Google'), ada); assert.doesNotMatch(html, /name="firebase"/); assert.doesNotMatch(r.headers.get('content-security-policy'), /apis\.google/);
    assert.equal((await fetch(`${o}/api/google`, { method: 'POST', headers: { origin: o }, body: JSON.stringify({ token: token() }) })).status, 503); await x.stop();
  }
});
test('basis data lama mendapat kolom baru tanpa kehilangan akun', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'pindah-')), file = path.join(dir, 'a.db');
  try {
    const db = new DatabaseSync(file); db.exec("CREATE TABLE users(id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL, seat INTEGER NOT NULL DEFAULT 0, pass TEXT NOT NULL, recovery TEXT NOT NULL, created_at INTEGER NOT NULL) STRICT; INSERT INTO users VALUES('u1','a@b.test','A',2,'x.y','x.y',1)"); db.close();
    for (let i = 0; i < 2; i++) { const a = new Accounts(file); assert.deepEqual(a.view(a.q.byId.get('u1')), { id: 'u1', email: 'a@b.test', name: 'A', seat: 2, google: false, password: true }); a.close(); }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
