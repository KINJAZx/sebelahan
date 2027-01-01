import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { WebSocket } from 'ws';
import { createApp } from '../../server/index.js';
import { DistributedLimiter, MemoryLimiter, Semaphore, sameSecret, secLog } from '../../server/security.js';
import { dbUji } from '../bantu/db.js';

const PASS = randomBytes(10).toString('base64url');
const silentLog = { warn() {}, error() {}, log() {} };

async function startApp(opts = {}) {
  const db = opts.db || await dbUji();
  const app = createApp({ log: silentLog, ...opts, db });
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
  const base = `127.0.0.1:${app.server.address().port}`;
  return { app, base, stop: () => app.stop() };
}

function wsConnect(url, headers = {}) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url, { headers });
    const msgs = [];
    ws.on('message', (d) => msgs.push(JSON.parse(d)));
    ws.once('open', () => resolve({ ws, msgs }));
    ws.once('unexpected-response', (_req, res) => reject(Object.assign(new Error(`HTTP ${res.statusCode}`), { status: res.statusCode })));
    ws.once('error', reject);
  });
}

test('sameSecret membandingkan secara aman tanpa error', () => {
  assert.equal(sameSecret('abc123', 'abc123'), true);
  assert.equal(sameSecret('abc123', 'abc124'), false);
  assert.equal(sameSecret('abc', 'abcd'), false);
  assert.equal(sameSecret('', ''), false);
  assert.equal(sameSecret(null, 'abc'), false);
});

test('MemoryLimiter menjaga batas LRU sehingga banjir IP acak tidak membuat OOM', () => {
  let t = 1_000_000;
  const lim = new MemoryLimiter({ maxKeys: 50, now: () => t });
  for (let i = 0; i < 500; i++) {
    assert.equal(lim.take(`ip:${i}`, 5, 1).ok, true);
  }
  assert.ok(lim.map.size <= 50);
  const hit = lim.take('burst', 2, 0.5);
  assert.equal(hit.ok, true);
  assert.equal(lim.take('burst', 2, 0.5).ok, true);
  const blocked = lim.take('burst', 2, 0.5);
  assert.equal(blocked.ok, false);
  assert.ok(blocked.retryAfter >= 1);
  t += 700_000;
  lim.sweep(600_000);
  assert.equal(lim.map.size, 0);
});

test('DistributedLimiter membatasi jendela atomik di Postgres dan pulih setelah kedaluwarsa', async () => {
  const db = await dbUji();
  let t = 10_000;
  const lim = new DistributedLimiter({ db, now: () => t });
  try {
    assert.equal((await lim.take('k1', 3, 60_000)).ok, true);
    assert.equal((await lim.take('k1', 3, 60_000)).ok, true);
    assert.equal((await lim.take('k1', 3, 60_000)).ok, true);
    const blocked = await lim.take('k1', 3, 60_000);
    assert.equal(blocked.ok, false);
    assert.ok(blocked.retryAfter >= 59);
    t += 61_000;
    assert.equal((await lim.take('k1', 3, 60_000)).ok, true);
    t += 61_000;
    await lim.sweep();
    assert.equal((await db.q('SELECT * FROM rate_limits')).length, 0);
  } finally {
    await db.tutup();
  }
});

test('secLog menyaring semua field rahasia dari keluaran audit', () => {
  const lines = [];
  const log = { warn: (...a) => lines.push(a.join(' ')) };
  secLog(log, 'auth_test', {
    ip: '203.0.113.5', path: '/api/masuk',
    password: 'rahasia-password', token: 'rahasia-token', secret: 'rahasia-secret',
    cookie: 'sesi=abc', credential: 'turn-cred', recovery: 'aaaa-bbbb', ticket: 'tiket-1', hash: 'h123',
  });
  assert.equal(lines.length, 1);
  assert.match(lines[0], /203\.0\.113\.5/);
  for (const forbidden of ['rahasia-password', 'rahasia-token', 'rahasia-secret', 'sesi=abc', 'turn-cred', 'aaaa-bbbb', 'tiket-1', 'h123']) {
    assert.ok(!lines[0].includes(forbidden), `bocor: ${forbidden}`);
  }
});

test('GET /api/config hanya memberi TURN ke pengguna terautentikasi dan WS mendorong config saat join', async () => {
  const s = await startApp({ env: { TURN_URL: 'turn:relay.contoh.test:3478', TURN_SECRET: 'kunci-turn-super-rahasia' } });
  try {
    // Anonim hanya dapat STUN, nol kredensial TURN.
    const anon = await (await fetch(`http://${s.base}/api/config`)).json();
    assert.equal(anon.iceServers.length, 1);
    assert.ok(!JSON.stringify(anon).includes('turn:'));
    assert.ok(!JSON.stringify(anon).includes('credential'));

    const { user } = await s.app.accounts.register({ email: 'turn@contoh.test', name: 'Turn', password: PASS });
    const token = await s.app.accounts.openSession(user.id);

    // Cookie login mendapat TURN.
    const withCookie = await (await fetch(`http://${s.base}/api/config`, { headers: { cookie: `sesi=${token}` } })).json();
    assert.equal(withCookie.iceServers.length, 2);
    assert.ok(withCookie.iceServers[1].username && withCookie.iceServers[1].credential);
    assert.ok(!JSON.stringify(withCookie).includes('kunci-turn-super-rahasia'));

    // Bearer ekstensi Safari juga mendapat TURN.
    const withBearer = await (await fetch(`http://${s.base}/api/config`, {
      headers: { origin: 'safari-web-extension://12345678-abcd-ef00-1234-567890abcdef', authorization: `Bearer ${token}` },
    })).json();
    assert.equal(withBearer.iceServers.length, 2);

    // WebSocket mendorong pesan `config` berisi TURN SEBELUM `joined` saat membuat party.
    const { ws, msgs } = await wsConnect(`ws://${s.base}/ws`, { cookie: `sesi=${token}`, origin: `http://${s.base}` });
    const gotJoined = new Promise((resolve, reject) => {
      const id = setTimeout(() => reject(new Error('timeout joined')), 3000);
      ws.on('message', (d) => { const m = JSON.parse(d); if (m.t === 'joined') { clearTimeout(id); resolve(m); } });
    });
    ws.send(JSON.stringify({ t: 'create', url: 'https://youtu.be/aqz-KE-bpKQ' }));
    await gotJoined;
    const cfgIdx = msgs.findIndex((m) => m.t === 'config');
    const joinIdx = msgs.findIndex((m) => m.t === 'joined');
    assert.ok(cfgIdx !== -1 && cfgIdx < joinIdx, `config (${cfgIdx}) harus sebelum joined (${joinIdx})`);
    assert.equal(msgs[cfgIdx].iceServers.length, 2);
    assert.ok(msgs[cfgIdx].iceServers[1].credential);
    ws.close();
    assert.ok(msgs.length >= 1);
  } finally {
    await s.stop();
  }
});

test('ORIGIN_SECRET mengunci HTTP & WebSocket agar akses langsung ke origin ditolak 403', async () => {
  const secret = randomBytes(24).toString('hex');
  const s = await startApp({ env: { ORIGIN_SECRET: secret } });
  try {
    assert.equal((await fetch(`http://${s.base}/api/health`)).status, 403);
    assert.equal((await fetch(`http://${s.base}/api/health`, { headers: { 'x-origin-verify': 'salah' } })).status, 403);
    assert.equal((await fetch(`http://${s.base}/api/health`, { headers: { 'x-origin-verify': secret } })).status, 200);

    await assert.rejects(() => wsConnect(`ws://${s.base}/ws`, { origin: `http://${s.base}` }), (e) => e.status === 403);
    const okWs = await wsConnect(`ws://${s.base}/ws`, { origin: `http://${s.base}`, 'x-origin-verify': secret });
    okWs.ws.close();
  } finally {
    await s.stop();
  }
});

test('WebSocket menolak tanpa Origin di mode ketat, membatasi koneksi per IP, dan memutus soket anonim yang menggantung', async () => {
  const s = await startApp({ env: { MAX_WS_PER_IP: '2', WS_AUTH_TIMEOUT_MS: '120', REQUIRE_ORIGIN: '1' } });
  try {
    // Tanpa Origin di mode ketat harus ditolak 403.
    await assert.rejects(() => wsConnect(`ws://${s.base}/ws`), (e) => e.status === 403);

    // 2 soket diizinkan, soket ke-3 dari IP sama ditolak 429.
    const c1 = await wsConnect(`ws://${s.base}/ws`, { origin: `http://${s.base}` });
    const c2 = await wsConnect(`ws://${s.base}/ws`, { origin: `http://${s.base}` });
    const closed1 = new Promise((r) => c1.ws.once('close', r));
    const closed2 = new Promise((r) => c2.ws.once('close', r));
    await assert.rejects(() => wsConnect(`ws://${s.base}/ws`, { origin: `http://${s.base}` }), (e) => e.status === 429);

    // Kedua soket anonim idle diputus otomatis dengan kode 4008.
    assert.equal(await closed1, 4008);
    assert.equal(await closed2, 4008);

    // Setelah tutup, slot IP bebas lagi.
    const c3 = await wsConnect(`ws://${s.base}/ws`, { origin: `http://${s.base}` });
    c3.ws.close();
  } finally {
    await s.stop();
  }
});

test('Semaphore scrypt membatasi konkurensi dan mengembalikan 503 saat penuh', async () => {
  const sem = new Semaphore({ max: 1, maxQueue: 0, waitMs: 50 });
  const s = await startApp({ env: {}, scryptSemaphore: sem });
  try {
    const req = () => fetch(`http://${s.base}/api/masuk`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: `http://${s.base}` },
      body: JSON.stringify({ email: 'a@b.test', password: PASS }),
    });
    const [r1, r2] = await Promise.all([req(), req()]);
    const statuses = [r1.status, r2.status].sort((a, b) => a - b);
    assert.deepEqual(statuses, [401, 503]);
    const overloaded = r1.status === 503 ? r1 : r2;
    assert.equal(overloaded.headers.get('retry-after'), '3');
  } finally {
    await s.stop();
  }
});

test('Batas maksimum 12 sesi aktif per akun memangkas sesi paling lama', async () => {
  let t = 100_000;
  const s = await startApp({ env: {}, now: () => t });
  try {
    const { user } = await s.app.accounts.register({ email: 'sesi@contoh.test', name: 'Sesi', password: PASS });
    const tokens = [];
    for (let i = 0; i < 15; i++) {
      t += 1000;
      tokens.push(await s.app.accounts.openSession(user.id));
    }
    for (let i = 0; i < 3; i++) assert.equal(await s.app.accounts.session(tokens[i]), null);
    for (let i = 3; i < 15; i++) assert.equal((await s.app.accounts.session(tokens[i]))?.id, user.id);
  } finally {
    await s.stop();
  }
});

test('Header keamanan HTTPS, cookie __Host-sesi, migrasi sesi lama, dan validasi Content-Type/ukuran body', async () => {
  const s = await startApp({ env: { PUBLIC_URL: 'https://sebelahan.com' } });
  try {
    const home = await fetch(`http://${s.base}/`);
    assert.equal(home.status, 200);
    assert.equal(home.headers.get('strict-transport-security'), 'max-age=31536000; includeSubDomains; preload');
    assert.equal(home.headers.get('x-frame-options'), 'DENY');
    assert.equal(home.headers.get('cross-origin-opener-policy'), 'same-origin-allow-popups');
    assert.equal(home.headers.get('cross-origin-resource-policy'), 'same-site');
    assert.equal(home.headers.get('x-permitted-cross-domain-policies'), 'none');
    assert.match(home.headers.get('content-security-policy'), /upgrade-insecure-requests/);

    // Sidebar ekstensi tetap boleh ditanam di provider tanpa X-Frame-Options: DENY.
    const sb = await fetch(`http://${s.base}/ext-sidebar?service=netflix`);
    assert.equal(sb.status, 200);
    assert.equal(sb.headers.get('x-frame-options'), null);
    assert.equal(sb.headers.get('cross-origin-resource-policy'), 'cross-origin');

    // Daftar di HTTPS memakai __Host-sesi + Secure dan membersihkan cookie sesi lama.
    const reg = await fetch(`http://${s.base}/api/daftar`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: `http://${s.base}` },
      body: JSON.stringify({ email: 'https@contoh.test', name: 'Aman', password: PASS }),
    });
    assert.equal(reg.status, 200);
    const cookies = reg.headers.getSetCookie();
    assert.ok(cookies.some((c) => c.startsWith('__Host-sesi=') && c.includes('Secure') && c.includes('HttpOnly') && c.includes('Path=/')));
    assert.ok(cookies.some((c) => c.startsWith('sesi=;') && c.includes('Max-Age=0')));

    // Cookie lama (`sesi=...`) tetap diterima dan dimigrasi ke `__Host-sesi`.
    const { user } = await s.app.accounts.register({ email: 'lama@contoh.test', name: 'Lama', password: PASS });
    const legacy = await s.app.accounts.openSession(user.id);
    const me = await fetch(`http://${s.base}/api/saya`, { headers: { cookie: `sesi=${legacy}` } });
    assert.equal((await me.json()).user?.id, user.id);
    assert.ok(me.headers.getSetCookie().some((c) => c.startsWith(`__Host-sesi=${legacy}`)));

    // Non-JSON POST ditolak 415 dan body >8KB ditolak 413.
    const badCt = await fetch(`http://${s.base}/api/masuk`, {
      method: 'POST',
      headers: { 'content-type': 'text/plain', origin: `http://${s.base}` },
      body: 'halo',
    });
    assert.equal(badCt.status, 415);

    const huge = await fetch(`http://${s.base}/api/masuk`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: `http://${s.base}` },
      body: JSON.stringify({ email: 'x@y.test', password: 'a'.repeat(9000) }),
    });
    assert.equal(huge.status, 413);
  } finally {
    await s.stop();
  }
});
