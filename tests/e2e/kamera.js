// Sambungan kamera dan mikrofon harus pulih walau kedua orang terputus dan masuk ulang hampir bersamaan.
import assert from 'node:assert/strict';
import { Suite } from './lib.js';

const s = new Suite('kamera'); s.ignore = [/preload/i];
await s.server(); const p = s.watch(await (await s.browser()).newPage(), 'mesh'); await p.goto(`${s.origin}/help`);
await s.step('dua orang menyalakan kamera dan mikrofon', () => p.evaluate(async () => {
    const { Mesh } = await import('/shared/panel/rtc.js'); const wait = (ms) => new Promise((r) => setTimeout(r, ms)); const m = {}, got = {};
    const make = (id, to) => { m[id] = new Mesh({ iceServers: [], send: () => {} }); m[id].addEventListener('stream', (e) => { got[id] = e.detail.stream; }); };
    // Satu soket per penerima: pesan tiba berurutan, dan yang masih di jalan hilang bila soketnya terputus.
    const inbox = { a: Promise.resolve(), b: Promise.resolve() }, epoch = { a: 0, b: 0 }, ses = { a: 'a0', b: 'b0' }, list = () => ['a', 'b'].map((id) => ({ id, online: true, session: ses[id] })); make('a', 'b'); make('b', 'a');
    const deliver = (to, fn) => { const e = epoch[to]; inbox[to] = inbox[to].then(() => wait(Math.random() * 10)).then(() => { if (e === epoch[to]) fn(); }); };
    for (const [id, to] of [['a', 'b'], ['b', 'a']]) m[id].send = (x) => { const d = JSON.parse(JSON.stringify(x.data)); deliver(to, () => m[to].signal(id, d)); };
    m.a.reset('a', list()); m.b.reset('b', list()); await m.a.toggle('cam', true); await m.a.toggle('mic', true); await m.b.toggle('mic', true);
    // Bukti yang dipakai: paket media sungguhan bertambah untuk setiap jalur yang ditampilkan.
    const live = async (id, n) => {
      const s = got[id], pc = [...m[id].peers.values()][0]?.pc; if (!s || !pc || s.getTracks().length !== n) return false;
      let k = 0; for (const t of s.getTracks()) for (const x of (await pc.getStats(t)).values()) if (x.type === 'inbound-rtp' && x.packetsReceived > 2) k++; return k === n;
    };
    Object.assign(window, { uji: { m, got, wait, epoch, ses, list, deliver, live } });
}));
// 25 putaran, dibagi lima supaya tiap panggilan pendek
for (let part = 0; part < 5; part++) await s.step(`sambungan pulih, putaran ${part * 5 + 1} sampai ${part * 5 + 5}`, async () => {
  const bad = await p.evaluate(async (from) => {
    const { m, got, wait, epoch, ses, list, deliver, live } = window.uji, fail = [];
    for (let i = from; i < from + 5; i++) {
      const back = (id, to) => { epoch[id]++; ses[id] = id + epoch[id]; const now = ses[id]; m[id].reset(id, list()); deliver(to, () => { m[to].setMember({ id, online: false }); m[to].setMember({ id, online: true, session: now }); }); };
      const go = [() => back('a', 'b'), () => back('b', 'a')]; if (i % 2) go.reverse(); go[0](); if (i % 3) await wait(Math.random() * 25); go[1]();
      let ok = false; for (let k = 0; k < 40 && !ok; k++) { await wait(50); ok = await live('a', 1) && await live('b', 2); }
      if (!ok) { const q = (x) => { const e = [...m[x].peers.values()][0]; return [e?.pc.signalingState, e?.pc.connectionState, e?.pair, got[x]?.getTracks().map((t) => t.kind + t.muted)]; }; fail.push([i, q('a'), q('b')]); if (fail.length > 2) break; }
    }
    return fail;
  }, part * 5);
  assert.deepEqual(bad, []);
});
await s.end();
