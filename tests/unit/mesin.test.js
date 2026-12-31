// Dua mesin dengan satu database, seperti di Vercel: orang di satu party bisa tersambung ke mesin yang berbeda.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { WebSocket } from 'ws';
import { createApp } from '../../server/index.js';
import { Db } from '../../server/db.js';
import { akun, dbUji } from '../bantu/db.js';

const FILM = 'https://www.netflix.com/watch/81296027', sleep = (ms) => new Promise((r) => setTimeout(r, ms)); let db, mesin, n = 0;
before(async () => {
  db = await dbUji(); await db.siap();
  mesin = await Promise.all([0, 1].map(async () => { const app = createApp({ env: {}, jedaStatus: 60, db: db.url ? new Db({ url: db.url }) : db }); await new Promise((r) => app.server.listen(0, '127.0.0.1', r)); return app; }));
});
after(async () => { for (const app of mesin) await app.stop(); await db.tutup().catch(() => {}); });
async function orang(name) { const id = `mesin${++n}`; await akun(db, id, name); return { id, cookie: `sesi=${await mesin[0].accounts.openSession(id)}` }; }
async function soket(app, o, pertama) {
  const ws = new WebSocket(`ws://127.0.0.1:${app.server.address().port}/ws`, { headers: { cookie: o.cookie } }), got = []; let kode = null; ws.on('message', (d) => got.push(JSON.parse(d))); ws.on('close', (k) => { kode = k; }); await new Promise((r) => ws.on('open', r));
  const s = { ws, got, get kode() { return kode; }, send: (m) => ws.send(JSON.stringify(m)), tunggu: async (f) => { for (let i = 0; i < 300; i++) { const m = got.find(f); if (m) return m; await sleep(10); } throw new Error(`tidak datang: ${f}\n${JSON.stringify(got.slice(-4))}`); } };
  if (pertama) s.send(pertama); return s;
}
async function berdua() {
  const [a, b] = [await orang('Ayu'), await orang('Budi')], pa = await soket(mesin[0], a, { t: 'create', url: FILM }), ja = await pa.tunggu((m) => m.t === 'joined'), pb = await soket(mesin[1], b, { t: 'join', room: ja.room }), jb = await pb.tunggu((m) => m.t === 'joined');
  await pa.tunggu((m) => m.t === 'member' && m.member.id === jb.you); return { a, b, pa, pb, ja, jb, tutup: () => { pa.ws.close(); pb.ws.close(); } };
}

test('chat, putar, kamera, dan teman menyeberang antarmesin', async () => {
  const { pa, pb, ja, jb, tutup } = await berdua();
  pb.send({ t: 'chat', text: 'halo dari mesin lain' }); await pa.tunggu((m) => m.entry?.text === 'halo dari mesin lain'); await pb.tunggu((m) => m.entry?.text === 'halo dari mesin lain');
  pa.send({ t: 'play', playing: true, position: 42 }); const p = await pb.tunggu((m) => m.t === 'play'); assert.ok(p.playback.position >= 42); assert.equal(p.by, ja.you);
  const besar = 'x'.repeat(20_000); pa.send({ t: 'signal', to: jb.you, data: { sdp: besar } }); assert.equal((await pb.tunggu((m) => m.t === 'signal')).data.sdp, besar);
  pa.send({ t: 'teman', to: jb.you, aksi: 'minta' }); await pb.tunggu((m) => m.t === 'hubungan' && m.list[ja.you] === 'incoming'); pb.send({ t: 'teman', to: ja.you, aksi: 'minta' }); await pa.tunggu((m) => m.t === 'hubungan' && m.list[jb.you] === 'friend');
  tutup();
});
test('pesan yang datang bersamaan dari dua mesin sampai lengkap dan berurutan sama', async () => {
  const { pa, pb, tutup } = await berdua(); for (let i = 0; i < 5; i++) { pa.send({ t: 'chat', text: `a${i}` }); pb.send({ t: 'chat', text: `b${i}` }); }
  const chat = (s) => s.got.filter((m) => m.t === 'chat' && !m.entry.system).map((m) => m.entry.text); for (let i = 0; i < 200 && (chat(pa).length < 10 || chat(pb).length < 10); i++) await sleep(10);
  assert.equal(chat(pa).length, 10); assert.deepEqual(chat(pa), chat(pb)); assert.deepEqual(chat(pa).filter((t) => t[0] === 'a'), ['a0', 'a1', 'a2', 'a3', 'a4']); tutup();
});
test('pindah soket ke mesin lain tidak terlihat oleh siapa pun', async () => {
  const { b, pa, pb, ja, jb, tutup } = await berdua(), sesi = jb.members.find((m) => m.id === jb.you).session; pb.send({ t: 'media', cam: true, mic: true }); await pa.tunggu((m) => m.member?.cam); pa.got.length = 0;
  const baru = await soket(mesin[0], b, { t: 'join', room: ja.room, lanjut: sesi }), j = await baru.tunggu((m) => m.t === 'joined'); assert.equal(j.lanjut, true); assert.equal(j.you, jb.you); assert.equal(j.members, undefined);
  pb.send({ t: 'chat', text: 'dari soket lama' }); await pa.tunggu((m) => m.entry?.text === 'dari soket lama'); pb.ws.close(); await sleep(200);
  baru.send({ t: 'chat', text: 'dari soket baru' }); await pa.tunggu((m) => m.entry?.text === 'dari soket baru'); await baru.tunggu((m) => m.entry?.text === 'dari soket baru');
  assert.deepEqual(pa.got.filter((m) => ['member', 'left'].includes(m.t)), []); assert.equal((await mesin[0].ruang.info(ja.room)).count, 2);
  const curi = await soket(mesin[0], await orang('Cici'), { t: 'join', room: ja.room, lanjut: sesi }); assert.equal((await curi.tunggu((m) => m.t === 'joined')).lanjut, undefined, 'sesi orang lain tidak bisa dilanjutkan'); curi.ws.close(); baru.ws.close(); tutup();
});
test('membuka party di tab lain mengambil kursinya, juga dari mesin lain', async () => {
  const { a, pa, pb, ja, tutup } = await berdua(), lagi = await soket(mesin[1], a, { t: 'join', room: ja.room }); await lagi.tunggu((m) => m.t === 'joined'); await pa.tunggu((m) => m.code === 'replaced');
  pa.send({ t: 'chat', text: 'tab lama' }); lagi.send({ t: 'chat', text: 'tab baru' }); await pb.tunggu((m) => m.entry?.text === 'tab baru'); assert.equal(pb.got.some((m) => m.entry?.text === 'tab lama'), false); lagi.ws.close(); tutup();
});
test('sandi diganti: soket di semua mesin terputus', async () => {
  const { a, pa, pb, tutup } = await berdua(), dua = await soket(mesin[1], a, { t: 'hadir' }); await sleep(100); await mesin[0].pos.kirim([['x', a.id]]);
  for (let i = 0; i < 200 && !(pa.kode && dua.kode); i++) await sleep(10); assert.deepEqual([pa.kode, dua.kode], [4001, 4001]); assert.equal(pb.kode, null); tutup();
});
test('mesin yang mati mendadak: kursinya dilepas mesin lain', async () => {
  const { a, pb, ja, tutup } = await berdua(), [k] = await db.q('SELECT mesin FROM sambungan WHERE uid=$1', [a.id]);
  await db.q("UPDATE sambungan SET mesin='mati' WHERE uid=$1", [a.id]); assert.ok(k); for (const s of await mesin[1].pos.denyut()) await mesin[1].lepas(s);
  const m = await pb.tunggu((x) => x.t === 'member' && x.member.id === ja.you && !x.member.online); assert.equal(m.member.cam, false); assert.equal((await db.q('SELECT 1 FROM sambungan WHERE uid=$1', [a.id])).length, 0); tutup();
});
test('mesin yang sempat dianggap mati menyuruh semua orang menyambung lagi', async () => {
  const { pa, tutup } = await berdua(); await db.q('DELETE FROM mesin WHERE id=$1', [mesin[0].pos.id]); await mesin[0].pos.denyut(); for (let i = 0; i < 200 && !pa.kode; i++) await sleep(10); assert.equal(pa.kode, 1012); tutup();
});
test('saluran antarmesin putus: soket ditutup supaya tidak ada pesan yang hilang diam-diam', { skip: !process.env.UJI_PG }, async () => {
  const { a, pa, ja, tutup } = await berdua(); await db.q("SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname=current_database() AND query ILIKE 'LISTEN%'"); for (let i = 0; i < 300 && !pa.kode; i++) await sleep(10); assert.equal(pa.kode, 1012);
  const lagi = await soket(mesin[0], a, { t: 'join', room: ja.room }); await lagi.tunggu((m) => m.t === 'joined'); lagi.send({ t: 'chat', text: 'kembali' }); await lagi.tunggu((m) => m.entry?.text === 'kembali'); lagi.ws.close(); tutup();
});
