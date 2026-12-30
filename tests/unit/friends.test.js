import test from 'node:test';
import assert from 'node:assert/strict';
import { Accounts } from '../../server/accounts.js';
import { BATAS, Friends } from '../../server/friends.js';

function rig(n = 3) {
  const acc = new Accounts(), f = new Friends(acc.db); const ids = [];
  for (let i = 0; i < n; i++) { const id = `u${String(i).padStart(3, '0')}`; acc.q.add.run(id, `${id}@contoh.test`, `Orang ${i}`, 0, '', '', 1); ids.push(id); }
  return { acc, f, ids };
}
const satu = (f, uid, jenis) => f.list(uid)[jenis][0]?.id;

test('minta, terima, lalu hapus', () => {
  const { f, ids: [a, b] } = rig(); assert.deepEqual(f.ask(a, b), { rel: 'sent', tell: true }); assert.equal(f.relation(a, b), 'sent'); assert.equal(f.relation(b, a), 'incoming'); assert.equal(f.incoming(b), 1); assert.equal(f.incoming(a), 0);
  assert.deepEqual(f.ask(a, b), { rel: 'sent', tell: false }); assert.throws(() => f.act(a, 'terima', satu(f, a, 'keluar')), /sudah diproses/);
  assert.equal(f.act(b, 'terima', satu(f, b, 'masuk')).rel, 'friend'); assert.equal(f.relation(a, b), 'friend'); assert.equal(f.list(a).teman[0].name, 'Orang 1'); assert.deepEqual(f.friendIds(b).map((x) => x.uid), [a]);
  assert.equal(f.act(a, 'hapus', satu(f, a, 'teman')).tell, true); assert.equal(f.relation(b, a), 'none');
});
test('saling meminta langsung berteman; diri sendiri ditolak', () => {
  const { f, ids: [a, b] } = rig(); f.ask(b, a); assert.deepEqual(f.ask(a, b), { rel: 'friend', tell: true }); assert.throws(() => f.ask(a, a), /link-mu sendiri/);
});
test('menolak tidak memberi tahu pengirim, dan yang menolak bisa berubah pikiran', () => {
  const { f, ids: [a, b] } = rig(); f.ask(a, b); assert.equal(f.act(b, 'tolak', satu(f, b, 'masuk')).tell, false); assert.equal(f.relation(a, b), 'sent'); assert.equal(f.relation(b, a), 'none'); assert.equal(f.incoming(b), 0);
  assert.equal(f.ask(b, a).rel, 'friend');
});
test('orang luar tidak bisa mengubah hubungan orang lain', () => {
  const { f, ids: [a, b, c] } = rig(); f.ask(a, b); const id = satu(f, b, 'masuk'); for (const x of ['terima', 'tolak', 'batal', 'hapus', 'blokir', 'constructor', undefined]) assert.throws(() => f.act(c, x, id)); assert.throws(() => f.act(b, 'toString', id)); assert.throws(() => f.act(b, 'terima', {}));
});
test('blokir memutus pertemanan dan tidak ketahuan', () => {
  const { f, ids: [a, b, c] } = rig(); f.ask(a, b); f.ask(b, a); assert.equal(f.block(b, a).tell, true); assert.equal(f.relation(b, a), 'blocked'); assert.equal(f.relation(a, b), 'none');
  assert.deepEqual(f.ask(a, b), { rel: 'sent', tell: false }); assert.equal(f.list(b).masuk.length, 0); assert.throws(() => f.ask(b, a), /Buka dulu blokirnya/);
  f.act(b, 'buka-blokir', f.list(b).blokir[0].id); assert.equal(f.relation(b, a), 'none'); assert.equal(f.incoming(b), 0);
  f.ask(c, b); assert.equal(f.act(b, 'blokir', satu(f, b, 'masuk')).tell, false); assert.equal(f.relation(c, b), 'sent'); assert.throws(() => f.act(a, 'buka-blokir', f.list(b).blokir[0].id));
});
test('batas teman dan permintaan', () => {
  const { f, ids } = rig(BATAS.teman + 60), [a, b] = ids; for (const x of ids.slice(2, 2 + BATAS.terkirim)) f.ask(a, x); assert.throws(() => f.ask(a, ids.at(-1)), /belum dijawab/);
  for (const x of ids.slice(2, 2 + BATAS.teman)) { f.ask(x, b); f.ask(b, x); } assert.throws(() => f.ask(b, ids.at(-1)), /paling banyak 200/);
});
test('kode link bisa diganti, dan hapus akun membersihkan semuanya', () => {
  const { acc, f, ids: [a, b, c] } = rig(); const k = f.code(a); assert.match(k, /^[a-z0-9]{12}$/); assert.equal(f.code(a), k); assert.equal(f.byCode(k).id, a); const k2 = f.newCode(a); assert.equal(f.byCode(k), null); assert.equal(f.byCode(k2).id, a); assert.equal(f.byCode(null), null);
  f.ask(a, b); f.ask(b, a); f.block(c, a); acc.q.remove.run(a); assert.deepEqual(f.list(b).teman, []); assert.deepEqual(f.list(c).blokir, []);
  new Friends(acc.db); // membuka database yang sudah punya tabelnya
});
