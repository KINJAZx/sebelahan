import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { WebSocket } from 'ws';
import { createApp } from '../../server/index.js';
import { akun, dbUji } from '../bantu/db.js';

let app, base, n = 0; const semua = [];
before(async () => { app = createApp({ env: {}, jedaStatus: 60, db: await dbUji() }); await new Promise((r) => app.server.listen(0, '127.0.0.1', r)); base = `127.0.0.1:${app.server.address().port}`; });
after(() => app.stop());
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function orang(name) { const id = `akun${++n}`.padEnd(16, 'x'); await akun(app.db, id, name); return { id, name, cookie: `sesi=${await app.accounts.openSession(id)}` }; }
async function soket(o, pertama = { t: 'hadir' }) {
  const ws = new WebSocket(`ws://${base}/ws`, { headers: { cookie: o.cookie } }), got = []; ws.on('message', (d) => { got.push(JSON.parse(d)); semua.push([o, String(d)]); }); await new Promise((r) => ws.on('open', r)); ws.send(JSON.stringify(pertama));
  const tunggu = async (f, apa = f) => { for (let i = 0; i < 150; i++) { const m = got.find(f); if (m) return m; await sleep(10); } throw new Error(`tidak datang: ${apa}\n${JSON.stringify(got.slice(-4))}`); };
  return { ws, got, tunggu, send: (m) => ws.send(JSON.stringify(m)) };
}
const api = async (o, path, body, head = {}) => { const r = await fetch(`http://${base}${path}`, { method: body ? 'POST' : 'GET', headers: { cookie: o?.cookie || '', origin: `http://${base}`, 'content-type': 'application/json', ...head }, body: body && JSON.stringify(body) }); const t = await r.text(); if (o) semua.push([o, t]); return { status: r.status, head: r.headers, ...(t ? JSON.parse(t) : {}) }; };
const temani = async (a, b) => { const { kode } = await api(b, '/api/teman'); await api(a, '/api/teman/link', { kode }); const { masuk } = await api(b, '/api/teman'); await api(b, '/api/teman', { aksi: 'terima', id: masuk[0].id }); };
const FILM = 'https://www.netflix.com/watch/81296027';

test('link teman, permintaan, dan status sampai seketika', async () => {
  const a = await orang('Ayu'), b = await orang('Budi'), sb = await soket(b); const { kode } = await api(b, '/api/teman'); assert.equal((await api(null, `/api/teman/link/${kode}`)).rel, null); assert.equal((await api(b, `/api/teman/link/${kode}`)).rel, 'saya');
  assert.equal((await api(a, '/api/teman/link', { kode })).rel, 'sent'); assert.equal((await sb.tunggu((m) => m.dari)).permintaan, 1); const { masuk } = await api(b, '/api/teman'); assert.equal((await api(b, '/api/teman', { aksi: 'terima', id: masuk[0].id })).teman[0].name, 'Ayu');
  const sa = await soket(a); await sb.tunggu((m) => m.status === 'online'); assert.equal((await api(a, '/api/teman')).teman[0].status, 'online'); sa.ws.close(); await sb.tunggu((m) => m.status === 'offline');
  assert.notEqual((await api(b, '/api/teman/link', { ganti: true })).kode, kode); assert.equal((await api(a, `/api/teman/link/${kode}`)).status, 404); assert.equal((await api(a, '/api/teman/link', { kode })).status, 404); sb.ws.close();
});
test('pindah halaman tidak terlihat offline', async () => {
  const a = await orang('Ayu'), b = await orang('Budi'); await temani(a, b); const sb = await soket(b), sa = await soket(a); await sb.tunggu((m) => m.status === 'online'); sa.ws.close(); await sleep(15); const lagi = await soket(a); await sleep(120); assert.equal(sb.got.some((m) => m.status === 'offline'), false); lagi.ws.close(); sb.ws.close();
});
test('berteman dari party, mengundang, dan batasnya', async () => {
  const a = await orang('Ayu'), b = await orang('Budi'), pa = await soket(a, { t: 'create', url: FILM }), { room } = await pa.tunggu((m) => m.t === 'joined'), pb = await soket(b, { t: 'join', room }), j = await pb.tunggu((m) => m.t === 'joined');
  pa.send({ t: 'teman', to: j.you, aksi: 'minta' }); const me = (await pb.tunggu((m) => m.t === 'hubungan' && Object.values(m.list)[0] === 'incoming')).list; pb.send({ t: 'teman', to: Object.keys(me)[0], aksi: 'minta' }); await pa.tunggu((m) => m.t === 'hubungan' && m.list[j.you] === 'friend');
  pa.send({ t: 'daftar-teman' }); const f = (await pa.tunggu((m) => m.t === 'teman')).list[0]; assert.equal(f.disini, true); pa.send({ t: 'undang', id: f.id }); assert.match((await pa.tunggu((m) => m.code === 'undang')).message, /sudah ada di party ini/);
  pb.send({ t: 'leave' }); await sleep(40); const hb = await soket(b); pa.send({ t: 'undang', id: f.id }); const u = (await hb.tunggu((m) => m.jenis === 'undangan')).undangan; assert.equal(u.room, room); assert.equal(u.name, 'Ayu'); await pa.tunggu((m) => m.t === 'diundang');
  pa.got.length = 0; pa.send({ t: 'undang', id: f.id }); assert.match((await pa.tunggu((m) => m.code === 'undang')).message, /satu menit lagi/); assert.equal((await api(b, '/api/kabar')).undangan.length, 1);
  await api(b, '/api/kabar', { abaikan: room }); assert.equal((await api(b, '/api/kabar')).undangan.length, 0); pa.got.length = 0; pa.send({ t: 'undang', id: 'bukan-teman' }); assert.match((await pa.tunggu((m) => m.code === 'undang')).message, /daftar temanmu/); pa.ws.close(); hb.ws.close();
});
test('undangan hilang saat party berakhir atau tidak berteman lagi', async () => {
  const a = await orang('Ayu'), b = await orang('Budi'); await temani(a, b); const pa = await soket(a, { t: 'create', url: FILM }), { room } = await pa.tunggu((m) => m.t === 'joined'), id = (await api(a, '/api/teman')).teman[0].id; pa.send({ t: 'undang', id }); await pa.tunggu((m) => m.t === 'diundang');
  assert.equal((await api(b, '/api/kabar')).undangan.length, 1); await app.db.q('DELETE FROM ruang WHERE id=$1', [room]); assert.equal((await api(b, '/api/kabar')).undangan.length, 0); pa.ws.close();
  const pc = await soket(a, { t: 'create', url: FILM }); await pc.tunggu((m) => m.t === 'joined'); pc.send({ t: 'undang', id }); await pc.tunggu((m) => m.t === 'diundang'); assert.equal((await api(b, '/api/kabar')).undangan.length, 1); await api(b, '/api/teman', { aksi: 'hapus', id }); assert.equal((await api(b, '/api/kabar')).undangan.length, 0); pc.ws.close();
});
test('yang diblokir pemandu keluar dari party dan tidak bisa kembali', async () => {
  const a = await orang('Ayu'), b = await orang('Budi'), pa = await soket(a, { t: 'create', url: FILM }), { room } = await pa.tunggu((m) => m.t === 'joined'), pb = await soket(b, { t: 'join', room }), j = await pb.tunggu((m) => m.t === 'joined');
  pa.send({ t: 'teman', to: j.you, aksi: 'blokir' }); const e = await pb.tunggu((m) => m.t === 'error'); assert.equal(e.code, 'tolak'); assert.equal(e.fatal, true); await pa.tunggu((m) => m.t === 'left' && m.id === j.you); pb.send({ t: 'chat', text: 'masih bisa' }); await sleep(60); assert.equal(pa.got.some((m) => m.entry?.text === 'masih bisa'), false);
  const lagi = await soket(b, { t: 'join', room }); assert.equal((await lagi.tunggu((m) => m.t === 'error')).code, 'tolak'); assert.equal((await api(b, '/api/teman')).teman.length, 0); for (const s of [pa, pb, lagi]) s.ws.close();
});
test('situs lain tidak bisa membaca atau mengubah kabar', async () => {
  const a = await orang('Ayu'); assert.equal((await api(a, '/api/kabar', null, { origin: 'https://evil.example' })).head.get('access-control-allow-origin'), null); assert.equal((await api(null, '/api/kabar')).status, 401);
  assert.equal((await fetch(`http://${base}/api/kabar`, { method: 'OPTIONS', headers: { origin: `chrome-extension://${'a'.repeat(32)}` } })).status, 405); assert.equal((await api(a, '/api/teman', { aksi: 'hapus', id: 'x' }, { origin: 'https://evil.example' })).status, 403);
});
test('id akun dan email orang lain tidak pernah terkirim', () => { assert.ok(semua.length > 40); for (const [o, teks] of semua) for (const m of teks.matchAll(/akun\d+x+/g)) assert.equal(m[0], o.id, teks); for (const [, teks] of semua) assert.ok(!teks.includes('@contoh.test')); });
