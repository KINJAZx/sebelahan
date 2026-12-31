import test from 'node:test';
import assert from 'node:assert/strict';
import { Rooms, RULES } from '../../server/rooms.js';

function setup() {
  let t = 1_000_000;
  const rooms = new Rooms({ now: () => t });
  const box = () => { const got = []; const f = (m) => got.push(structuredClone(m)); f.got = got; f.last = (k) => got.filter((m) => m.t === k).at(-1); return f; };
  return { rooms, box, tick: (ms) => { t += ms; }, get t() { return t; } };
}
const FILM = 'https://www.netflix.com/watch/81296027', LAIN = 'https://www.netflix.com/watch/70143836';
let uid = 0;
const user = (name) => ({ id: `u${++uid}`, name, seat: 0 });
function party(s, n = 2, opt = {}) {
  const list = [];
  const a = s.box(); const host = s.rooms.create(user(opt.name ?? 'Ayu'), { url: FILM }, a); list.push({ ...host, send: a });
  for (let i = 1; i < n; i++) { const b = s.box(); list.push({ ...s.rooms.join(user(`T${i}`), { room: host.room.id }, b), send: b }); }
  return list;
}

test('buat dan gabung', () => {
  const s = setup(); const [a, b] = party(s);
  assert.match(a.room.id, /^[a-z0-9]{10}$/);
  assert.equal(b.send.last('joined').members.length, 2);
  assert.equal(a.send.last('member').member.name, 'T1');
  assert.equal(s.rooms.info(a.room.id).count, 2);
});
test('ID akun tidak bocor ke peserta lain', () => {
  const s = setup(); const [a, b] = party(s);
  assert.ok(!JSON.stringify(b.send.got).includes(`"${a.member.uid}"`));
  assert.ok(!JSON.stringify(s.rooms.info(a.room.id)).includes(`"${a.member.uid}"`));
});
test('putar disiarkan dan memperhitungkan keterlambatan', () => {
  const s = setup(); const [a, b] = party(s);
  s.rooms.handle(b.room, b.member, { t: 'play', playing: true, position: 50, at: s.t - 200 });
  const p = a.send.last('play'); assert.equal(p.playback.position, 50.2); assert.equal(p.by, b.member.id);
});
test('aksi untuk video lama diabaikan', () => {
  const s = setup(); const [a] = party(s); const rev = a.room.playback.rev;
  s.rooms.handle(a.room, a.member, { t: 'play', playing: true, position: 5, videoId: 'lain' });
  assert.equal(a.room.playback.rev, rev);
});
test('posisi tidak masuk akal ditolak', () => {
  const s = setup(); const [a] = party(s); const rev = a.room.playback.rev;
  for (const position of [-1, NaN, Infinity, '5', null, 1e9]) s.rooms.handle(a.room, a.member, { t: 'play', playing: true, position });
  assert.equal(a.room.playback.rev, rev);
});
test('kunci kontrol hanya untuk pembuat party', () => {
  const s = setup(); const [a, b] = party(s);
  s.rooms.handle(b.room, b.member, { t: 'lock', on: true }); assert.equal(a.room.locked, false);
  s.rooms.handle(a.room, a.member, { t: 'lock', on: true }); assert.equal(a.room.locked, true);
  s.rooms.handle(b.room, b.member, { t: 'play', playing: true, position: 9 });
  assert.equal(b.send.last('play').denied, true); assert.equal(a.room.playback.playing, false);
  s.rooms.handle(b.room, b.member, { t: 'video', url: LAIN }); assert.equal(a.room.video.videoId, '81296027');
});
test('buffering menahan semua, lalu melanjutkan dari posisi yang sama', () => {
  const s = setup(); const [a, b] = party(s);
  s.rooms.handle(a.room, a.member, { t: 'play', playing: true, position: 10 }); s.tick(2000);
  s.rooms.handle(b.room, b.member, { t: 'buffering', on: true });
  assert.equal(a.room.playback.hold, true); assert.equal(a.room.playback.position, 12); s.tick(3000);
  s.rooms.handle(b.room, b.member, { t: 'buffering', on: false });
  assert.equal(a.room.playback.hold, false); assert.equal(a.room.playback.position, 12); assert.equal(a.room.playback.at, s.t);
});
test('penahanan berhenti setelah batas waktu dan tidak langsung terulang', () => {
  const s = setup(); const [a, b] = party(s);
  s.rooms.handle(a.room, a.member, { t: 'play', playing: true, position: 10 });
  s.rooms.handle(b.room, b.member, { t: 'buffering', on: true });
  s.tick(RULES.holdMax); s.rooms.sweep(); assert.equal(a.room.playback.hold, false);
  s.rooms.handle(b.room, b.member, { t: 'buffering', on: false }); s.rooms.handle(b.room, b.member, { t: 'buffering', on: true });
  assert.equal(a.room.playback.hold, false);
});
test('jeda saat ditahan tetap jeda setelah buffering selesai', () => {
  const s = setup(); const [a, b] = party(s);
  s.rooms.handle(a.room, a.member, { t: 'play', playing: true, position: 10 });
  s.rooms.handle(b.room, b.member, { t: 'buffering', on: true });
  s.rooms.handle(a.room, a.member, { t: 'play', playing: false, position: 10 });
  s.rooms.handle(b.room, b.member, { t: 'buffering', on: false });
  assert.equal(a.room.playback.playing, false); assert.equal(a.room.playback.hold, false);
});
test('peserta yang tersendat lalu putus tidak menahan party selamanya', () => {
  const s = setup(); const [a, b] = party(s);
  s.rooms.handle(a.room, a.member, { t: 'play', playing: true, position: 10 });
  s.rooms.handle(b.room, b.member, { t: 'buffering', on: true }); s.rooms.offline(b.room, b.member);
  assert.equal(a.room.playback.hold, false);
});
test('masuk ulang dengan akun yang sama mempertahankan identitas dan peran', () => {
  const s = setup(); const [a] = party(s);
  s.rooms.offline(a.room, a.member); s.tick(5000); s.rooms.sweep();
  const c = s.box(); const back = s.rooms.join({ id: a.member.uid, name: 'Ayu', seat: 0 }, { room: a.room.id }, c);
  assert.equal(back.member.id, a.member.id); assert.equal(back.room.hostId, a.member.id);
  assert.equal(c.last('joined').chat.filter((x) => x.text === 'Ayu bergabung').length, 1);
});
test('peran berpindah setelah pembuat party pergi', () => {
  const s = setup(); const [a, b] = party(s);
  s.rooms.offline(a.room, a.member); s.tick(RULES.grace); s.rooms.sweep();
  assert.equal(b.room.hostId, b.member.id); assert.equal(b.send.last('left').id, a.member.id);
});
test('ruang kosong dihapus', () => {
  const s = setup(); const [a] = party(s, 1);
  s.rooms.offline(a.room, a.member); s.tick(RULES.emptyTtl - 1); s.rooms.sweep(); assert.equal(s.rooms.rooms.size, 1);
  s.tick(1); s.rooms.sweep(); assert.equal(s.rooms.rooms.size, 0);
});
test('reaksi diteruskan sebagai kode, yang tidak dikenal dibuang', () => {
  const s = setup(); const [a, b] = party(s);
  s.rooms.handle(a.room, a.member, { t: 'react', kode: 'ngakak' }); assert.deepEqual(b.send.last('react'), { t: 'react', from: a.member.id, kode: 'ngakak' });
  for (const kode of ['😂', 'constructor', '<b>', 7, null]) s.rooms.handle(a.room, a.member, { t: 'react', kode });
  assert.equal(b.send.got.filter((m) => m.t === 'react').length, 1);
});
test('party penuh (maksimal 5 orang) dan semua bisa menyalakan kamera & mic', () => {
  assert.equal(RULES.maxMembers, 5);
  assert.equal(RULES.maxMedia, 5);
  const s = setup(); const list = party(s, RULES.maxMembers);
  assert.throws(() => s.rooms.join(user('X'), { room: list[0].room.id }, s.box()), /penuh/);
  for (const p of list) s.rooms.handle(p.room, p.member, { t: 'media', mic: true, cam: true });
  assert.equal(list.filter((p) => p.member.mic && p.member.cam).length, 5);
});
test('teks dibersihkan dan dipotong', () => {
  const s = setup(); const [a] = party(s, 1, { name: '  \u202eAyu\u0000   Lestari  ' });
  assert.equal(a.member.name, 'Ayu Lestari');
  s.rooms.handle(a.room, a.member, { t: 'chat', text: '😂'.repeat(600) });
  assert.equal([...a.send.last('chat').entry.text].length, RULES.chatLen);
  const n = a.send.got.length; s.rooms.handle(a.room, a.member, { t: 'chat', text: '   ' }); assert.equal(a.send.got.length, n);
});
test('sinyal hanya ke anggota ruang yang sama', () => {
  const s = setup(); const [a, b] = party(s); const [x] = party(s, 1);
  s.rooms.handle(a.room, a.member, { t: 'signal', to: b.member.id, data: { d: 1 } }); assert.equal(b.send.last('signal').from, a.member.id);
  s.rooms.handle(a.room, a.member, { t: 'signal', to: x.member.id, data: { d: 1 } }); assert.equal(x.send.last('signal'), undefined);
});
test('pembuat ruang tetap memegang kendali walau datang belakangan', () => {
  const s = setup(); const own = user('Ayu'), guest = user('Budi');
  const room = s.rooms.open(own, { url: FILM }); assert.equal(s.rooms.info(room.id).count, 0);
  const b = s.rooms.join(guest, { room: room.id }, s.box()); assert.equal(room.hostId, b.member.id);
  const a = s.rooms.join(own, { room: room.id }, s.box()); assert.equal(room.hostId, a.member.id);
  s.rooms.remove(room, a.member); assert.equal(room.hostId, b.member.id);
  s.rooms.join(own, { room: room.id }, s.box()); assert.equal(room.hostId, b.member.id, 'hanya kedatangan pertama yang mengambil kendali');
});
test('party dari layanan saja, judul menyusul, dan hitung mundur', () => {
  const s = setup(), a = s.box(), b = s.box(), { room } = s.rooms.create(user('Ayu'), { service: 'netflix' }, a), t = s.rooms.join(user('Budi'), { room: room.id }, b), host = [...room.members.values()][0];
  assert.deepEqual([room.video.service, room.video.videoId, room.video.title], ['netflix', '', '']);
  assert.throws(() => s.rooms.create(user('X'), {}, a), /tidak didukung/);
  s.rooms.handle(room, t.member, { t: 'video', title: 'Film Uji' }); assert.equal(a.last('title').title, 'Film Uji'); assert.equal(room.video.url, 'https://www.netflix.com/browse');
  s.rooms.handle(room, host, { t: 'play', playing: true, position: 60, at: s.t, aba: true }); const p = b.last('play').playback; assert.equal(p.at, s.t + RULES.aba); assert.equal(p.position, 60);
  s.tick(RULES.aba - 1000); assert.equal(s.rooms.info(room.id).position, 60, 'belum berjalan selama dihitung'); s.tick(3000); assert.equal(s.rooms.info(room.id).position, 62);
  s.rooms.handle(room, host, { t: 'lock', on: true }); s.rooms.handle(room, t.member, { t: 'play', playing: true, position: 5, at: s.t, aba: true }); assert.equal(b.last('play').denied, true); s.rooms.handle(room, t.member, { t: 'video', title: 'Lain' }); assert.equal(room.video.title, 'Film Uji');
});
test('putar, jeda, maju, dan mundur tercatat di chat beserta pelakunya', () => {
  const s = setup(); const [a, b] = party(s);
  const sys = (x) => x.send.got.filter((m) => m.t === 'chat' && m.entry.system).map((m) => m.entry.text);
  s.rooms.handle(a.room, a.member, { t: 'play', playing: true, position: 0, at: s.t });
  assert.equal(sys(b).at(-1), 'Ayu memutar video (0:00)');
  s.tick(10_000);
  s.rooms.handle(a.room, b.member, { t: 'play', playing: false, position: 10, at: s.t });
  assert.equal(sys(a).at(-1), 'T1 menjeda video (0:10)');
  s.rooms.handle(a.room, a.member, { t: 'play', playing: false, position: 30, at: s.t, geser: true });
  assert.equal(sys(b).at(-1), 'Ayu memajukan video ke 0:30');
  s.rooms.handle(a.room, b.member, { t: 'play', playing: false, position: 15, at: s.t, geser: true });
  assert.equal(sys(a).at(-1), 'T1 memundurkan video ke 0:15');
  const sebelum = sys(a).length;
  s.rooms.handle(a.room, a.member, { t: 'lock', on: true });
  s.rooms.handle(a.room, b.member, { t: 'play', playing: true, position: 25, at: s.t });
  assert.equal(sys(a).length, sebelum + 1, 'aksi yang ditolak tidak menambah notif putar');
});
