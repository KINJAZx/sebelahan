import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { gunzipSync } from 'node:zlib';
import { WebSocket } from 'ws';
import { createApp, iceServers } from '../../server/index.js';
import { dbUji } from '../bantu/db.js';
import { randomBytes } from 'node:crypto';

let app, base;
before(async () => { app = createApp({ env: {}, db: await dbUji() }); await new Promise((r) => app.server.listen(0, '127.0.0.1', r)); base = `127.0.0.1:${app.server.address().port}`; });
after(() => app.stop());

function client(headers = {}) {
  const ws = new WebSocket(`ws://${base}/ws`, { headers }); const got = []; const waits = [];
  ws.on('message', (d) => { const m = JSON.parse(d); got.push(m); for (const w of [...waits]) if (w.f(m)) { waits.splice(waits.indexOf(w), 1); w.r(m); } });
  return { ws, got, open: new Promise((r, j) => { ws.on('open', r); ws.on('error', j); }), send: (m) => ws.send(JSON.stringify(m)),
    next: (t) => new Promise((r, j) => { const h = got.find((m) => m.t === t); if (h) return r(h); const id = setTimeout(() => j(new Error('timeout ' + t)), 3000); waits.push({ f: (m) => m.t === t, r: (m) => { clearTimeout(id); r(m); } }); }) };
}
const call = async (path, body, { cookie = '', origin = `http://${base}` } = {}) => {
  const r = await fetch(`http://${base}${path}`, { method: 'POST', headers: { 'content-type': 'application/json', cookie, ...(origin ? { origin } : {}) }, body: JSON.stringify(body) });
  return { status: r.status, body: await r.json(), cookie: (r.headers.get('set-cookie') || '').split(';')[0], raw: r.headers.get('set-cookie') || '' };
};
let n = 0;
const PASS = randomBytes(9).toString('base64url');
/** Akun uji langsung lewat modul akun, supaya tidak memakan jatah pembatas laju. */
async function account(name) {
  const { user, recovery } = await app.accounts.register({ email: `uji${++n}@contoh.test`, name, password: PASS });
  return { user, recovery, cookie: `sesi=${await app.accounts.openSession(user.id)}` };
}
const raw = (path, method = 'GET') => new Promise((r, j) => { const q = request({ host: '127.0.0.1', port: base.split(':')[1], path, method }, (res) => { res.resume(); res.on('end', () => r(res)); }); q.on('error', j); q.end(); });

test('dua klien melewati seluruh alur lewat soket', async () => {
  const [ua, ub] = await Promise.all([account('Ayu'), account('Budi')]);
  const a = client({ cookie: ua.cookie }), b = client({ cookie: ub.cookie }); await Promise.all([a.open, b.open]);
  a.send({ t: 'create', url: 'https://youtu.be/aqz-KE-bpKQ', name: 'Palsu' }); const j = await a.next('joined');
  const info = await (await fetch(`http://${base}/api/ruang/${j.room}`)).json(); assert.equal(info.video.service, 'youtube'); assert.equal(info.host, 'Ayu');
  b.send({ t: 'join', room: j.room }); const jb = await b.next('joined');
  // Sinyal WebRTC diteruskan langsung tanpa mengunci baris ruang di database.
  a.send({ t: 'signal', to: jb.you, data: { pair: 'p', description: { type: 'offer', sdp: 'v=0' } } });
  const sig = await b.next('signal'); assert.equal(sig.from, j.you); assert.equal(sig.data.description.type, 'offer');
  b.send({ t: 'play', playing: true, position: 33 }); assert.ok((await a.next('play')).playback.position >= 33);
  a.send({ t: 'ping', c: 7 }); const p = await a.next('pong'); assert.equal(p.c, 7); assert.ok(p.serverTime > 1e12);
  a.ws.close(); b.ws.close();
});
test('ruang yang tidak ada memberi pesan jelas', async () => {
  const c = client({ cookie: (await account('A')).cookie }); await c.open; c.send({ t: 'join', room: 'aaaaaaaaaa' });
  const e = await c.next('error'); assert.equal(e.code, 'gone'); assert.equal(e.fatal, true); c.ws.close();
  assert.equal((await fetch(`http://${base}/api/ruang/aaaaaaaaaa`)).status, 404);
});
test('pesan rusak memutus koneksi tanpa menjatuhkan server', async () => {
  for (const bad of ['{', 'null', '[]', '{"t":5}', Buffer.from([1, 2])]) {
    const c = client(); await c.open; const closed = new Promise((r) => c.ws.on('close', r)); c.ws.send(bad); assert.equal(await closed, 1003);
  }
  const c = client({ cookie: (await account('A')).cookie }); await c.open; c.send({ t: '__proto__' }); c.send({ t: 'chat', text: 'x' }); c.send({ t: 'create', url: 5, name: {} });
  assert.equal((await c.next('error')).code, 'video'); c.ws.close();
  assert.equal((await fetch(`http://${base}/api/health`)).status, 200);
});
test('Origin asing ditolak, situs sendiri diterima', async () => {
  for (const origin of ['https://evil.example', `chrome-extension://${'a'.repeat(32)}`]) await assert.rejects(client({ origin }).open);
  const c = client({ origin: `http://${base}` }); await c.open; c.ws.close();
});
test('banjir chat dibatasi', async () => {
  const c = client({ cookie: (await account('A')).cookie }); await c.open; c.send({ t: 'create', url: 'https://www.netflix.com/watch/81296027' }); await c.next('joined');
  for (let i = 0; i < 20; i++) c.send({ t: 'chat', text: `p${i}` });
  assert.equal((await c.next('error')).code, 'slow'); c.send({ t: 'ping' }); await c.next('pong');
  assert.ok(c.got.filter((m) => m.t === 'chat' && !m.entry.system).length <= 7); c.ws.close();
});
test('berkas di luar folder web tidak bisa dibaca', async () => {
  for (const p of ['/../package.json', '/..%2fpackage.json', '/shared/../package.json', '/shared/..%2fserver%2findex.js', '/%2e%2e/server/index.js', '/download/../package.json', '/download/sebelahan-extension-1.0.0.zip', '/uji/unit/sync.test.js', '/index.html', '/%00', '/server/index.js']) {
    assert.equal((await raw(p)).statusCode, 404, p);
  }
  assert.equal((await raw('/%zz')).statusCode, 400); assert.equal((await raw('/', 'POST')).statusCode, 405);
});
test('modul bersama dilayani dengan tajuk keamanan', async () => {
  const r = await fetch(`http://${base}/shared/sync.js`); assert.equal(r.status, 200); await r.text();
  assert.match(r.headers.get('content-security-policy'), /frame-ancestors 'none'/); assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  const part = await fetch(`http://${base}/shared/sync.js`, { headers: { range: 'bytes=0-9' } }); assert.equal(part.status, 206); assert.equal((await part.text()).length, 10);
});
test('kredensial TURN dibuat sementara dan rahasianya tidak keluar', () => {
  const list = iceServers({ TURN_URL: 'turn:t.example:3478', TURN_SECRET: 'rahasia' }, 0);
  assert.equal(list[1].username, '21600:nonton'); assert.ok(!JSON.stringify(list).includes('rahasia')); assert.equal(iceServers({}).length, 1);
});

test('tanpa akun tidak bisa membuat atau bergabung', async () => {
  for (const m of [{ t: 'create', url: 'https://youtu.be/aqz-KE-bpKQ' }, { t: 'join', room: 'aaaaaaaaaa' }, { t: 'create', url: 'https://youtu.be/aqz-KE-bpKQ', token: 'x'.repeat(43) }, { t: 'create', url: 'https://youtu.be/aqz-KE-bpKQ', token: null }]) {
    const c = client(); await c.open; c.send(m); assert.equal((await c.next('error')).code, 'auth'); c.ws.close();
  }
});
test('halaman party mengarahkan ke halaman masuk dan kembali lagi', async () => {
  for (const p of ['/start?v=1', '/account', '/room/aaaaaaaaaa']) { const r = await raw(p); assert.equal(r.statusCode, 302); assert.equal(r.headers.location, `/sign-in?next=${encodeURIComponent(p)}`); }
});
test('daftar, masuk, dan keluar lewat API', async () => {
  const email = 'Baru@Contoh.test';
  const d = await call('/api/daftar', { email, name: ' Sari ', password: PASS });
  assert.equal(d.status, 200); assert.equal(d.body.user.email, 'baru@contoh.test'); assert.equal(d.body.user.name, 'Sari'); assert.match(d.body.recovery, /^(\w{4}-){3}\w{4}$/);
  assert.match(d.raw, /HttpOnly; SameSite=Lax/);
  assert.equal((await call('/api/daftar', { email, name: 'X', password: PASS })).status, 409);
  assert.equal((await call('/api/masuk', { email, password: 'salah-sekali' })).status, 401);
  const m = await call('/api/masuk', { email, password: PASS }); assert.equal(m.status, 200);
  const me = async (cookie) => (await (await fetch(`http://${base}/api/saya`, { headers: { cookie } })).json()).user;
  assert.equal((await me(m.cookie)).name, 'Sari');
  for (const path of ['/start', '/api/saya']) {
    const response = await fetch(`http://${base}${path}`, { headers: { cookie: m.cookie } });
    assert.equal(response.headers.get('set-cookie'), m.raw);
  }
  assert.equal((await call('/api/saya', { name: 'Sari W', seat: 3 }, { cookie: m.cookie })).body.user.seat, 3);
  await call('/api/keluar', {}, { cookie: m.cookie }); assert.equal(await me(m.cookie), null); assert.equal((await me(d.cookie)).name, 'Sari W');
});
test('masukan akun yang salah ditolak dengan petunjuk', async () => {
  const f = async (b) => { const r = await app.accounts.register(b).catch((e) => e); return r.field; };
  assert.equal(await f({ email: 'x', name: 'A', password: PASS }), 'email'); assert.equal(await f({ email: 'q@q.test', name: ' ', password: PASS }), 'name');
  assert.equal(await f({ email: 'q@q.test', name: 'A', password: 'pendek' }), 'password'); assert.equal(await f(undefined), 'email');
});
test('POST dari situs lain ditolak', async () => {
  const { cookie } = await account('A');
  for (const origin of ['https://evil.example', null, `chrome-extension://${'a'.repeat(32)}`]) assert.equal((await call('/api/saya', { name: 'B' }, { cookie, origin })).status, 403);
});
test('ganti sandi dan pemulihan mengeluarkan semua perangkat', async () => {
  const a = await account('R'); const other = await app.accounts.openSession(a.user.id);
  const r = await app.accounts.recover({ email: a.user.email, code: a.recovery.toUpperCase().replaceAll('-', ' '), password: PASS + 'x' });
  assert.equal(await app.accounts.session(other), null);
  await assert.rejects(app.accounts.login({ email: a.user.email, password: PASS }), /tidak cocok/);
  await assert.rejects(app.accounts.recover({ email: a.user.email, code: a.recovery, password: PASS }), /tidak cocok/, 'kode lama hangus');
  await app.accounts.changePassword(a.user.id, { old: PASS + 'x', password: PASS }); assert.notEqual(r.recovery, a.recovery);
});
test('hapus akun butuh sandi dan memutus sambungan', async () => {
  const a = await account('H'); const c = client({ cookie: a.cookie }); await c.open; c.send({ t: 'create', url: 'https://youtu.be/aqz-KE-bpKQ' }); await c.next('joined');
  assert.equal((await call('/api/hapus-akun', { password: 'salah-sekali' }, { cookie: a.cookie })).status, 401);
  const closed = new Promise((r) => c.ws.on('close', r)); assert.equal((await call('/api/hapus-akun', { password: PASS }, { cookie: a.cookie })).status, 200);
  assert.equal(await closed, 4001); assert.equal(await app.accounts.byEmail(a.user.email), undefined);
});
test('tebakan sandi dibatasi', async () => {
  let last; for (let i = 0; i < 12; i++) last = await call('/api/masuk', { email: 'tebak@contoh.test', password: 'salah-sekali' }); assert.equal(last.status, 429);
});
test('basis data tidak menyimpan sandi, kode, atau token mentah', async () => {
  const a = await account('S'); const t = await app.accounts.openSession(a.user.id);
  const dump = JSON.stringify([await app.db.q('SELECT * FROM users'), await app.db.q('SELECT * FROM sessions')]);
  for (const s of [PASS, a.recovery, a.recovery.replaceAll('-', ''), t]) assert.ok(!dump.includes(s));
});

test('berkas teks dikompres, isinya sama, dan ETag tetap berlaku', async () => {
  const get = (h) => new Promise((r) => request(`http://${base}/js/film.js`, { headers: h }, (res) => { const c = []; res.on('data', (d) => c.push(d)); res.on('end', () => r({ status: res.statusCode, headers: res.headers, body: Buffer.concat(c) })); }).end());
  const [plain, packed] = await Promise.all([get({}), get({ 'accept-encoding': 'gzip' })]);
  assert.equal(plain.headers['content-encoding'], undefined); assert.equal(packed.headers['content-encoding'], 'gzip'); assert.ok(packed.body.length < plain.body.length); assert.deepEqual(gunzipSync(packed.body), plain.body);
  assert.equal((await get({ 'accept-encoding': 'gzip', 'if-none-match': packed.headers.etag })).status, 304);
});
test('kursi yang dipilih saat daftar disimpan, yang aneh diabaikan', async () => {
  const make = (seat) => app.accounts.register({ email: `kursi${seat}@contoh.test`, name: 'Kursi', password: PASS, seat });
  assert.equal((await make(4)).user.seat, 4); const odd = (await make(99)).user.seat; assert.ok(odd >= 0 && odd < 6);
});

test('CSP hanya dilonggarkan untuk Google Translate setelah bahasa dipilih', async () => {
  const csp = async (cookie) => (await fetch(`http://${base}/help`, { headers: cookie ? { cookie } : {} })).headers.get('content-security-policy');
  const biasa = await csp(); assert.ok(!/unsafe-inline|translate/.test(biasa));
  for (const v of ['googtrans=/id/en', 'sesi=x; googtrans=%2Fid%2Fzh-CN']) { const c = await csp(v); assert.match(c, /script-src [^;]*translate\.google\.com/); assert.match(c, /style-src [^;]*'unsafe-inline'/); assert.ok(!/script-src [^;]*unsafe/.test(c)); assert.match(c, /object-src 'none'/); }
  for (const v of ['googtrans=', 'googtrans=/id/', 'xgoogtrans=/id/en', 'googtrans=/id/<script>']) assert.equal(await csp(v), biasa, v);
});
test('halaman hanya berisi teks Indonesia dan alamat yang ada', async () => {
  const { readdirSync, readFileSync } = await import('node:fs'); const web = new URL('../../web/', import.meta.url);
  const files = [...readdirSync(web).filter((f) => f.endsWith('.html')), ...readdirSync(new URL('bagian/', web)).map((f) => `bagian/${f}`)];
  for (const f of files) {
    const html = readFileSync(new URL(f, web), 'utf8'); if (!f.includes('/')) assert.match(html, /<html lang="id">/, f);
    const teks = html.replace(/<[^>]+>/g, ' ') + [...html.matchAll(/(?:content|aria-label|placeholder|data-kosong)="([^"]*)"/g)].map((m) => m[1]).join(' ');
    assert.doesNotMatch(teks, /\b(the|your|you|with|and|this|that|for|friends?|sign|choose|movie|party’s)\b/i, f);
    for (const [, href] of html.matchAll(/href="(\/[^"]*)"/g)) assert.ok([200, 302].includes((await raw(href)).statusCode), `${f}: ${href}`);
  }
});
test('teks di dalam skrip juga berbahasa Indonesia', async () => {
  const { readdirSync, readFileSync } = await import('node:fs'), akar = new URL('../../', import.meta.url);
  for (const d of ['web/js/', 'shared/', 'shared/panel/', 'server/']) for (const f of readdirSync(new URL(d, akar)).filter((x) => x.endsWith('.js'))) {
    for (const [, teks] of readFileSync(new URL(d + f, akar), 'utf8').replace(/^\s*(\/\/|\/?\*).*$/gm, '').matchAll(/['`]([A-Z][^'`\n]* [^'`\n]*)['`]/g)) assert.doesNotMatch(teks, /\b(the|your|you|please|again|[a-z]+’(s|t|re|ll|ve))\b/i, `${d}${f}`);
  }
});
test('autentikasi ekstensi Chrome & Safari memakai tiket sekali pakai', async () => {
  const a = await account('Ekstensi');
  for (const extOrigin of [`chrome-extension://${'b'.repeat(32)}`, 'safari-web-extension://12345678-abcd-ef00-1234-567890abcdef']) {
    const me = await fetch(`http://${base}/api/ext/me`, { headers: { cookie: a.cookie, origin: extOrigin, 'x-sebelahan-ext': '1' } });
    assert.equal(me.status, 200); assert.equal(me.headers.get('access-control-allow-origin'), extOrigin); assert.equal((await me.json()).user.name, 'Ekstensi');
    const tanpaHeader = await fetch(`http://${base}/api/ext/ticket`, { method: 'POST', headers: { cookie: a.cookie, origin: extOrigin } });
    assert.equal(tanpaHeader.status, 403);
    const tRes = await fetch(`http://${base}/api/ext/ticket`, { method: 'POST', headers: { cookie: a.cookie, origin: extOrigin, 'x-sebelahan-ext': '1' } });
    assert.equal(tRes.status, 200); const { ticket } = await tRes.json(); assert.match(ticket, /^[\w-]{43}$/);
    const pRes = await fetch(`http://${base}/api/ext/party`, { method: 'POST', headers: { 'content-type': 'application/json', cookie: a.cookie, origin: extOrigin, 'x-sebelahan-ext': '1' }, body: JSON.stringify({ url: 'https://www.netflix.com/watch/81296027', title: 'Ayah, Aku Mau Cerita' }) });
    assert.equal(pRes.status, 200); const { room } = await pRes.json();
    const ws = new WebSocket(`ws://${base}/ws?ticket=${ticket}`, { headers: { origin: extOrigin } });
    await new Promise((r, j) => { ws.on('open', r); ws.on('error', j); });
    const joined = new Promise((r) => ws.on('message', (d) => { const m = JSON.parse(d); if (m.t === 'joined') r(m); }));
    ws.send(JSON.stringify({ t: 'join', room }));
    assert.equal((await joined).video.title, 'Ayah, Aku Mau Cerita');
    ws.close();
    // Tiket yang sudah dipakai harus hangus bila dicoba lagi.
    const ws2 = new WebSocket(`ws://${base}/ws?ticket=${ticket}`, { headers: { origin: extOrigin } });
    await new Promise((r, j) => { ws2.on('open', r); ws2.on('error', j); });
    const err = new Promise((r) => ws2.on('message', (d) => { const m = JSON.parse(d); if (m.t === 'error') r(m); }));
    ws2.send(JSON.stringify({ t: 'join', room }));
    assert.equal((await err).code, 'auth');
    ws2.close();
  }
  // Alur token Bearer khusus Safari ITP (tanpa cookie lintas-situs): cetak token same-origin, pakai di ekstensi, lalu cabut.
  const cross = await fetch(`http://${base}/api/ext/session`, { method: 'POST', headers: { cookie: a.cookie, origin: 'https://evil.example' } });
  assert.equal(cross.status, 403);
  const ses = await fetch(`http://${base}/api/ext/session`, { method: 'POST', headers: { cookie: a.cookie, origin: `http://${base}` } });
  assert.equal(ses.status, 200);
  const { token, user } = await ses.json();
  assert.equal(user.name, 'Ekstensi'); assert.match(token, /^[\w-]{43}$/);
  const safariOrigin = 'safari-web-extension://99999999-abcd-ef00-1234-567890abcdef';
  const meBearer = await fetch(`http://${base}/api/ext/me`, { headers: { origin: safariOrigin, 'x-sebelahan-ext': '1', authorization: `Bearer ${token}` } });
  assert.equal(meBearer.status, 200); assert.equal((await meBearer.json()).user.name, 'Ekstensi');
  const tBearer = await fetch(`http://${base}/api/ext/ticket`, { method: 'POST', headers: { origin: safariOrigin, 'x-sebelahan-ext': '1', authorization: `Bearer ${token}` } });
  assert.equal(tBearer.status, 200); assert.match((await tBearer.json()).ticket, /^[\w-]{43}$/);
  await fetch(`http://${base}/api/ext/logout`, { method: 'POST', headers: { origin: safariOrigin, 'x-sebelahan-ext': '1', authorization: `Bearer ${token}` } });
  const afterLogout = await fetch(`http://${base}/api/ext/me`, { headers: { origin: safariOrigin, 'x-sebelahan-ext': '1', authorization: `Bearer ${token}` } });
  assert.equal((await afterLogout.json()).user, null);
  const sh = await fetch(`http://${base}/install-safari.sh`);
  assert.equal(sh.status, 200); assert.match(sh.headers.get('content-type'), /text\/plain/);
  const shBody = await sh.text();
  assert.ok(shBody.startsWith('#!/usr/bin/env bash') && shBody.includes('sebelahan-safari.zip'));
  // Party dari ekstensi wajib membawa URL film asli (tidak boleh dari beranda /browse).
  for (const badBody of [{ service: 'netflix' }, { url: 'https://www.netflix.com/browse' }]) {
    const r = await fetch(`http://${base}/api/ext/party`, { method: 'POST', headers: { 'content-type': 'application/json', cookie: a.cookie, origin: safariOrigin, 'x-sebelahan-ext': '1' }, body: JSON.stringify(badBody) });
    assert.equal(r.status, 400);
  }
  // Endpoint auto-update live untuk sidebar, popup, dan versi ekstensi.
  const sb = await fetch(`http://${base}/ext-sidebar?service=netflix`);
  assert.equal(sb.status, 200);
  assert.match(sb.headers.get('content-security-policy'), /frame-ancestors [^;]*https:\/\/www\.netflix\.com/);
  assert.match(sb.headers.get('permissions-policy'), /camera=\*.*microphone=\*/);
  const pop = await fetch(`http://${base}/ext-popup`);
  assert.equal(pop.status, 200);
  assert.match(pop.headers.get('content-security-policy'), /frame-ancestors [^;]*safari-web-extension:\/\/\*/);
  const ver = await fetch(`http://${base}/api/ext/version`);
  assert.equal(ver.status, 200);
  assert.equal((await ver.json()).version, '1.1.7');
});
