import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { akun, dbUji } from '../bantu/db.js';
import { BATAS, Friends } from '../../server/friends.js';

const db = await dbUji(), f = new Friends(db); let ke = 0; after(() => db.tutup());
async function rig(n = 3) { const ids = [], awal = ++ke; for (let i = 0; i < n; i++) { const id = `u${awal}x${String(i).padStart(3, '0')}`; await akun(db, id, `Orang ${i}`); ids.push(id); } return { f, ids }; }
const satu = async (f, uid, jenis) => (await f.list(uid))[jenis][0]?.id;

test('minta, terima, lalu hapus', async () => {
  const { f, ids: [a, b] } = await rig(); assert.deepEqual(await f.ask(a, b), { rel: 'sent', tell: true }); assert.equal(await f.relation(a, b), 'sent'); assert.equal(await f.relation(b, a), 'incoming'); assert.equal(await f.incoming(b), 1); assert.equal(await f.incoming(a), 0);
  assert.deepEqual(await f.ask(a, b), { rel: 'sent', tell: false }); await assert.rejects(async () => await f.act(a, 'terima', await satu(f, a, 'keluar')), /sudah diproses/);
  assert.equal((await f.act(b, 'terima', await satu(f, b, 'masuk'))).rel, 'friend'); assert.equal(await f.relation(a, b), 'friend'); assert.equal((await f.list(a)).teman[0].name, 'Orang 1'); assert.deepEqual((await f.friendIds(b)).map((x) => x.uid), [a]);
  assert.equal((await f.act(a, 'hapus', await satu(f, a, 'teman'))).tell, true); assert.equal(await f.relation(b, a), 'none');
});
test('saling meminta langsung berteman; diri sendiri ditolak', async () => {
  const { f, ids: [a, b] } = await rig(); await f.ask(b, a); assert.deepEqual(await f.ask(a, b), { rel: 'friend', tell: true }); await assert.rejects(async () => await f.ask(a, a), /link-mu sendiri/);
});
test('menolak tidak memberi tahu pengirim, dan yang menolak bisa berubah pikiran', async () => {
  const { f, ids: [a, b] } = await rig(); await f.ask(a, b); assert.equal((await f.act(b, 'tolak', await satu(f, b, 'masuk'))).tell, false); assert.equal(await f.relation(a, b), 'sent'); assert.equal(await f.relation(b, a), 'none'); assert.equal(await f.incoming(b), 0);
  assert.equal((await f.ask(b, a)).rel, 'friend');
});
test('orang luar tidak bisa mengubah hubungan orang lain', async () => {
  const { f, ids: [a, b, c] } = await rig(); await f.ask(a, b); const id = await satu(f, b, 'masuk'); for (const x of ['terima', 'tolak', 'batal', 'hapus', 'blokir', 'constructor', undefined]) await assert.rejects(async () => await f.act(c, x, id)); await assert.rejects(async () => await f.act(b, 'toString', id)); await assert.rejects(async () => await f.act(b, 'terima', {}));
});
test('blokir memutus pertemanan dan tidak ketahuan', async () => {
  const { f, ids: [a, b, c] } = await rig(); await f.ask(a, b); await f.ask(b, a); assert.equal((await f.block(b, a)).tell, true); assert.equal(await f.relation(b, a), 'blocked'); assert.equal(await f.relation(a, b), 'none');
  assert.deepEqual(await f.ask(a, b), { rel: 'sent', tell: false }); assert.equal((await f.list(b)).masuk.length, 0); await assert.rejects(async () => await f.ask(b, a), /Buka dulu blokirnya/);
  await f.act(b, 'buka-blokir', (await f.list(b)).blokir[0].id); assert.equal(await f.relation(b, a), 'none'); assert.equal(await f.incoming(b), 0);
  await f.ask(c, b); assert.equal((await f.act(b, 'blokir', await satu(f, b, 'masuk'))).tell, false); assert.equal(await f.relation(c, b), 'sent'); await assert.rejects(async () => await f.act(a, 'buka-blokir', (await f.list(b)).blokir[0].id));
});
test('batas teman dan permintaan', async () => {
  const { f, ids } = await rig(BATAS.teman + 60), [a, b] = ids; for (const x of ids.slice(2, 2 + BATAS.terkirim)) await f.ask(a, x); await assert.rejects(async () => await f.ask(a, ids.at(-1)), /belum dijawab/);
  for (const x of ids.slice(2, 2 + BATAS.teman)) { await f.ask(x, b); await f.ask(b, x); } await assert.rejects(async () => await f.ask(b, ids.at(-1)), /paling banyak 200/);
});
test('kode link bisa diganti, dan hapus akun membersihkan semuanya', async () => {
  const { f, ids: [a, b, c] } = await rig(); const k = await f.code(a); assert.match(k, /^[a-z0-9]{12}$/); assert.equal(await f.code(a), k); assert.equal((await f.byCode(k)).id, a); const k2 = await f.newCode(a); assert.equal(await f.byCode(k), null); assert.equal((await f.byCode(k2)).id, a); assert.equal(await f.byCode(null), null);
  await f.ask(a, b); await f.ask(b, a); await f.block(c, a); await db.q('DELETE FROM users WHERE id=$1', [a]); assert.deepEqual((await f.list(b)).teman, []); assert.deepEqual((await f.list(c)).blokir, []);
});
