// Uji E2E kamera & mikrofon WebRTC dua arah (termasuk toggle kamera ON/OFF/ON, audio tanpa kamera, dan 3 peserta serentak).
import assert from 'node:assert/strict';
import { sleep, Suite, until } from './lib.js';

const s = new Suite('webrtc');
await s.server();
const br = await s.browser();
const ctxA = await br.createBrowserContext();
const ctxB = await br.createBrowserContext();
const ctxC = await br.createBrowserContext();
const a = s.watch(await ctxA.newPage(), 'A');
const b = s.watch(await ctxB.newPage(), 'B');
const c = s.watch(await ctxC.newPage(), 'C');

let room;
await s.step('tiga peserta mendaftar dan masuk ke satu party yang sama', async () => {
  await Promise.all([s.signUp(a, 'Arae'), s.signUp(b, 'Hannaia'), s.signUp(c, 'Raka')]);
  room = await s.party(a, 'https://www.netflix.com/watch/81296027');
  await Promise.all([b.goto(`${s.origin}/room/${room}`), c.goto(`${s.origin}/room/${room}`)]);
  await Promise.all([a, b, c].map((p) => until('3 peserta hadir', () => p.$$eval('.nb-seats li', (l) => l.length === 3))));
});

const remoteVideoLive = (page, count) => page.$$eval('.nb-seats li:not(.is-me) video', (list, n) =>
  list.filter((v) => v.classList.contains('is-live') && v.videoWidth > 0 && !v.paused).length >= n, count);
const remoteAudioLive = (page, count) => page.$$eval('.nb-seats li:not(.is-me) audio', (list, n) =>
  list.filter((el) => el.srcObject?.getAudioTracks().some((t) => t.readyState !== 'ended') && !el.muted && !el.paused).length >= n, count);

await s.step('media asimetris: A kamera saja, B mic saja -> saling lihat/dengar lalu keduanya nyalakan sisanya serentak', async () => {
  await a.click('.nb-tool:nth-child(2)');
  await b.click('.nb-tool:nth-child(1)');
  await Promise.all([
    until('B melihat kamera A (A cam only)', () => remoteVideoLive(b, 1)),
    until('C melihat kamera A (A cam only)', () => remoteVideoLive(c, 1)),
    until('A mendengar mic B (B mic only)', () => remoteAudioLive(a, 1)),
    until('C mendengar mic B (B mic only)', () => remoteAudioLive(c, 1)),
  ]);
  // Sekarang A nyalakan mic & B nyalakan kamera serentak (memakai ulang transceiver recvonly -> sendrecv!)
  await Promise.all([a.click('.nb-tool:nth-child(1)'), b.click('.nb-tool:nth-child(2)')]);
  await Promise.all([
    until('kamera lokal A aktif', () => a.$eval('.is-me video', (v) => v.classList.contains('is-live') && v.videoWidth > 0)),
    until('kamera lokal B aktif', () => b.$eval('.is-me video', (v) => v.classList.contains('is-live') && v.videoWidth > 0)),
    until('A melihat kamera B', () => remoteVideoLive(a, 1)),
    until('B melihat kamera A', () => remoteVideoLive(b, 1)),
    until('C melihat kamera A & B', () => remoteVideoLive(c, 2)),
    until('A mendengar suara B', () => remoteAudioLive(a, 1)),
    until('B mendengar suara A', () => remoteAudioLive(b, 1)),
    until('C mendengar suara A & B', () => remoteAudioLive(c, 2)),
  ]);
});

await s.step('C ikut menyalakan kamera & mic -> semua 3 peserta saling melihat dan mendengar', async () => {
  await c.click('.nb-tool:nth-child(2)');
  await c.click('.nb-tool:nth-child(1)');
  await Promise.all([
    until('A melihat B & C', () => remoteVideoLive(a, 2)),
    until('B melihat A & C', () => remoteVideoLive(b, 2)),
    until('C melihat A & B', () => remoteVideoLive(c, 2)),
    until('A mendengar B & C', () => remoteAudioLive(a, 2)),
    until('B mendengar A & C', () => remoteAudioLive(b, 2)),
    until('C mendengar A & B', () => remoteAudioLive(c, 2)),
  ]);
});

await s.step('A mematikan lalu menyalakan kamera lagi -> B dan C kembali ke avatar lalu melihat kamera baru A', async () => {
  await a.click('.nb-tool:nth-child(2)');
  await until('B melihat hanya 1 kamera remote saat A mati', () => b.$$eval('.nb-seats li:not(.is-me) video.is-live', (l) => l.length === 1));
  await sleep(300);
  await a.click('.nb-tool:nth-child(2)');
  await until('B melihat kamera A menyala kembali', () => remoteVideoLive(b, 2));
  await until('C melihat kamera A menyala kembali', () => remoteVideoLive(c, 2));
  await until('suara tetap jalan setelah toggle kamera', () => remoteAudioLive(b, 2) && remoteAudioLive(c, 2));
});

await s.end();
