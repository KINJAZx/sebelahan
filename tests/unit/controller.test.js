import { describe, test, after } from 'node:test';
import assert from 'node:assert/strict';
import { Controller } from '../../shared/controller.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const live = [];
after(() => { for (const c of live.splice(0)) c.destroy(); });
/** Pemutar tiruan yang waktunya berjalan sungguhan. */
function rig({ settle = 100, playing = false, position = 0, may = () => true, allow = () => true, blockPlay = false } = {}) {
  let on = playing, pos = position, at = Date.now(), fn = () => {}; const sent = []; const f = { stalled: false, ad: false, source: 'x', blockPlay };
  const where = () => pos + (on ? (Date.now() - at) / 1000 : 0);
  const set = (o, p) => { pos = p; on = o; at = Date.now(); fn(); };
  const adapter = { canRate: false, settle, listen: (g) => { fn = g; return () => { fn = () => {}; }; }, rate() {}, read: () => ({ unsure: !!f.unsure, ready: true, playing: on, position: where(), duration: 1000, live: false, ended: false, ...f }),
    play: () => (f.blockPlay ? Promise.reject(Object.assign(new Error(), { name: 'NotAllowedError' })) : (set(true, where()), Promise.resolve())), pause: () => set(false, where()), seek: (s) => set(on, s) };
  let blocked = false;
  const c = new Controller({ send: (m) => sent.push(m), serverNow: () => Date.now(), mayControl: may, allowUserAction: allow, onBlocked: (b) => { blocked = b; } });
  live.push(c);
  const pb = (rev, playing, position) => ({ rev, playing, position, at: Date.now(), hold: false });
  return { c, adapter, sent, f, pb, user: { play: () => set(true, where()), pause: () => set(false, where()), seek: (s) => set(on, s) }, get on() { return on; }, get pos() { return where(); }, get blocked() { return blocked; }, plays: () => sent.filter((m) => m.t === 'play') };
}

// Tiap uji menunggu waktu sungguhan dan tidak saling memengaruhi, jadi berjalan bersamaan.
describe('pengendali pemutar', { concurrency: true }, () => {
test('posisi yang belum pasti: geseran pengguna ditunggu lalu dikirim, bukan ditarik balik', async () => {
  const r = rig(); r.c.setPlayback(r.pb(1, false, 10)); r.c.attach(r.adapter, 'v'); await sleep(250);
  r.f.unsure = true; r.user.seek(90); await sleep(1300); assert.deepEqual(r.plays(), []); assert.equal(r.pos, 90); r.f.unsure = false; await sleep(200);
  assert.deepEqual(r.plays().map((m) => m.position), [90]); assert.equal(r.pos, 90);
});
test('perintah party yang datang saat posisi belum pasti tetap dijalankan dan tidak dipantulkan', async () => {
  const r = rig(); r.c.setPlayback(r.pb(1, false, 10)); r.c.attach(r.adapter, 'v'); await sleep(250);
  r.f.unsure = true; r.c.setPlayback(r.pb(2, true, 10)); await sleep(500); assert.equal(r.on, false); r.f.unsure = false; await sleep(200); assert.equal(r.on, true); await sleep(1200); assert.equal(r.on, true); assert.deepEqual(r.plays(), []);
});
test('perintah putar yang datang sesaat setelah geser jarak jauh tidak dipantulkan', async () => {
  const r = rig({ settle: 600 }); r.c.setPlayback(r.pb(1, false, 10)); r.c.attach(r.adapter, 'v'); await sleep(50);
  r.c.setPlayback(r.pb(2, false, 100)); await sleep(150); r.c.setPlayback(r.pb(3, true, 100)); assert.equal(r.on, true); await sleep(900);
  assert.equal(r.on, true); assert.deepEqual(r.plays(), []);
});
test('aksi pengguna dikirim sekali; jawaban server tidak menarik balik aksi berikutnya', async () => {
  const r = rig(); r.c.setPlayback(r.pb(1, true, 10)); r.c.attach(r.adapter, 'v'); await sleep(250);
  r.user.pause(); await sleep(150); r.user.play(); await sleep(150); assert.deepEqual(r.plays().map((m) => m.playing), [false, true]);
  r.c.setPlayback(r.pb(2, false, 10.2), { mine: true }); assert.equal(r.on, true); r.c.setPlayback(r.pb(3, true, r.pos), { mine: true }); await sleep(200);
  assert.equal(r.on, true); assert.equal(r.plays().length, 2);
});
test('aksi yang tidak pernah dijawab kembali ke keadaan resmi', async () => {
  const r = rig(); r.c.setPlayback(r.pb(1, true, 10)); r.c.attach(r.adapter, 'v'); await sleep(250); r.user.pause(); await sleep(4300); assert.equal(r.on, true);
});
test('kontrol terkunci: aksi dikembalikan dan tidak dikirim', async () => {
  const r = rig({ may: () => false }); r.c.setPlayback(r.pb(1, true, 10)); r.c.attach(r.adapter, 'v'); await sleep(250); r.user.pause(); await sleep(250); assert.equal(r.on, true); assert.equal(r.plays().length, 0);
});
test('video yang ditahan browser tidak menjeda semua orang, dan menyusul setelah diklik', async () => {
  const r = rig({ blockPlay: true }); r.c.setPlayback(r.pb(1, true, 50)); r.c.attach(r.adapter, 'v'); await sleep(250); assert.equal(r.blocked, true); assert.equal(r.plays().length, 0);
  await sleep(1300); r.f.blockPlay = false; r.c.unblock(); await sleep(250); assert.equal(r.blocked, false); assert.equal(r.on, true); assert.ok(r.pos > 51); assert.equal(r.plays().length, 0);
});
test('video lain di elemen yang sama tidak dianggap geser ke awal', async () => {
  const r = rig(); r.c.setPlayback(r.pb(1, true, 300)); r.c.attach(r.adapter, 'v'); await sleep(250); r.f.source = 'y'; r.user.seek(0); await sleep(250); assert.equal(r.plays().length, 0); assert.ok(r.pos > 299);
});
test('tersendat dilaporkan setelah jeda singkat, iklan membuat pemutar dibiarkan', async () => {
  const r = rig(); r.c.setPlayback(r.pb(1, true, 10)); r.c.attach(r.adapter, 'v'); await sleep(150); r.f.stalled = true; await sleep(2100); assert.deepEqual(r.sent.at(-1), { t: 'buffering', on: true });
  r.f.stalled = false; await sleep(1100); assert.deepEqual(r.sent.at(-1), { t: 'buffering', on: false });
  r.f.ad = true; r.user.pause(); await sleep(1200); assert.deepEqual(r.sent.at(-1), { t: 'ad', on: true }); assert.equal(r.on, false); r.f.ad = false; await sleep(1100); assert.equal(r.on, true); assert.equal(r.plays().length, 0);
});
test('jeda kita yang mendarat terlambat tidak disiarkan sebagai jeda pengguna', async () => {
  const r = rig(); r.adapter.lagging = true; r.c.setPlayback(r.pb(1, true, 10)); r.c.attach(r.adapter, 'v'); await sleep(250);
  r.adapter.pause = () => setTimeout(() => r.user.pause(), 400); // seperti YouTube saat memuat: perintahnya baru terasa belakangan
  r.c.setPlayback({ ...r.pb(2, true, r.pos), hold: true }); await sleep(100); r.c.setPlayback(r.pb(3, true, r.pos)); await sleep(1000);
  assert.deepEqual(r.plays(), []); assert.equal(r.on, true);
  r.user.pause(); await sleep(250); assert.equal(r.plays().length, 1, 'jeda pengguna yang asli tetap dikirim'); assert.equal(r.plays()[0].playing, false);
});
test('pemutar yang belum pernah berjalan tidak dianggap dijeda orang', async () => {
  const r = rig({ blockPlay: true }); r.adapter.play = () => new Promise(() => {}); r.f.passive = true; // seperti YouTube yang ditahan tanpa pemberitahuan
  r.c.setPlayback(r.pb(1, true, 10)); r.c.attach(r.adapter, 'v'); await sleep(150); r.user.pause(); await sleep(1500);
  assert.deepEqual(r.plays(), []); r.f.passive = false; r.user.play(); await sleep(250); r.user.pause(); await sleep(400); assert.equal(r.plays().at(-1)?.playing, false, 'setelah berjalan, jeda pengguna dikirim lagi');
});
test('pemutar yang waktunya bergeser: geseran yang meleset diulang, tidak disiarkan', async () => {
  const r = rig(); r.adapter.verify = true; const raw = r.adapter.seek; let shift = 20; r.adapter.seek = (t) => { raw(t - shift); shift = 0; };
  r.c.setPlayback(r.pb(1, true, 50)); r.c.attach(r.adapter, 'v'); await sleep(1500); assert.equal(r.plays().length, 0); assert.ok(r.pos > 50); 
});
test('selisih yang belum dikoreksi tidak dikira geseran', async () => {
  const r = rig(); r.adapter.canRate = true; r.c.setPlayback(r.pb(1, true, 50)); r.c.attach(r.adapter, 'v'); await sleep(200); r.c.playback = { ...r.c.playback, position: 51.6 }; await sleep(1100);
  r.user.play(); await sleep(250); assert.equal(r.plays().length, 0); r.user.seek(80); await sleep(250); assert.equal(r.plays().length, 1);
});
test('tanpa interaksi nyata pada pemutar, jeda atau geser liar tidak disiarkan dan pemutar dipulihkan', async () => {
  let boleh = false;
  const r = rig({ allow: () => boleh }); r.c.setPlayback(r.pb(1, true, 50)); r.c.attach(r.adapter, 'v'); await sleep(250);
  r.user.pause(); await sleep(250);
  assert.equal(r.plays().length, 0, 'jeda tanpa klik/tombol pemutar tidak boleh disiarkan');
  assert.equal(r.on, true, 'pemutar otomatis tetap berjalan mengikuti party');
  r.user.seek(10); await sleep(250);
  assert.equal(r.plays().length, 0, 'geser liar tanpa interaksi tidak boleh disiarkan');
  boleh = true;
  r.user.pause(); await sleep(250);
  assert.equal(r.plays().length, 1, 'jeda sungguhan dari pengguna tetap disiarkan');
  assert.equal(r.plays()[0].playing, false);
});
test('mode reportBuffering=false tidak pernah mengirim sinyal buffering/jeda otomatis saat tersendat', async () => {
  const sent = [];
  const adapter = { canRate: false, settle: 100, listen: () => () => {}, rate() {}, play: () => Promise.resolve(), pause() {}, seek() {}, read: () => ({ ready: true, playing: true, position: 10, duration: 1000, stalled: true, ad: false, live: false, ended: false, source: 'x' }) };
  const c = new Controller({ send: (m) => sent.push(m), serverNow: () => Date.now(), mayControl: () => true, reportBuffering: false });
  live.push(c);
  c.setPlayback({ rev: 1, playing: true, position: 10, at: Date.now(), hold: false });
  c.attach(adapter, 'v');
  await sleep(1200);
  assert.deepEqual(sent.filter((m) => m.t === 'buffering' || m.t === 'play'), []);
});
});
