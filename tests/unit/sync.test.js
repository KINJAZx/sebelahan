import test from 'node:test';
import assert from 'node:assert/strict';
import { targetPosition, decide, isUserAction, ClockSync, formatTime } from '../../shared/sync.js';

const pb = (o = {}) => ({ rev: 1, playing: true, position: 100, at: 1000, hold: false, ...o });
const lc = (o = {}) => ({ playing: true, position: 100, duration: 600, ...o });

test('target maju saat diputar, diam saat dijeda atau ditahan', () => {
  assert.equal(targetPosition(pb(), 6000), 105);
  assert.equal(targetPosition(pb({ playing: false }), 6000), 100);
  assert.equal(targetPosition(pb({ hold: true }), 6000), 100);
});
test('selisih kecil dibiarkan, sedang dikoreksi halus, besar dilompati', () => {
  assert.deepEqual([decide({ playback: pb(), now: 1000, local: lc({ position: 100.2 }), canRate: true })].map((d) => [d.seek, d.rate, d.play])[0], [null, 1, null]);
  assert.equal(decide({ playback: pb(), now: 1000, local: lc({ position: 101 }), canRate: true }).rate, 0.95);
  assert.equal(decide({ playback: pb(), now: 1000, local: lc({ position: 99 }), canRate: true }).rate, 1.05);
  assert.equal(decide({ playback: pb(), now: 1000, local: lc({ position: 99 }) }).rate, 1);
  assert.equal(decide({ playback: pb(), now: 1000, local: lc({ position: 97 }), canRate: true }).seek, 100);
});
test('saat jeda posisi disamakan dengan teliti', () => {
  const d = decide({ playback: pb({ playing: false }), now: 9000, local: lc({ position: 101 }) });
  assert.equal(d.play, false); assert.equal(d.seek, 100);
});
test('video yang sudah habis tidak diputar ulang', () => {
  const d = decide({ playback: pb({ position: 599 }), now: 5000, local: lc({ playing: false, position: 600 }) });
  assert.equal(d.play, null); assert.equal(d.seek, null);
});
test('aksi pengguna dibedakan dari gema', () => {
  assert.equal(isUserAction({ playback: pb(), now: 1000, local: lc({ position: 100.4 }) }), false);
  assert.equal(isUserAction({ playback: pb(), now: 1000, local: lc({ playing: false }) }), true);
  assert.equal(isUserAction({ playback: pb(), now: 1000, local: lc({ position: 130 }) }), true);
  assert.equal(isUserAction({ playback: pb({ hold: true }), now: 1000, local: lc({ playing: false }) }), false);
});
test('jam memakai sampel dengan RTT terkecil', () => {
  const c = new ClockSync();
  c.add(0, 400, 5000); c.add(1000, 1020, 5000 + 1010 - 200); c.add(2000, 2900, 9999);
  assert.equal(c.rtt, 20); assert.equal(c.offset, 1010 - 5810);
  assert.equal(c.toLocal(c.toServer(777)), 777);
});
test('format waktu', () => { assert.equal(formatTime(65), '1:05'); assert.equal(formatTime(3661), '1:01:01'); assert.equal(formatTime(NaN), '0:00'); });
