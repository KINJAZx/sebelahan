import test from 'node:test';
import assert from 'node:assert/strict';
import { openService, resolveVideo, SERVICES } from '../../shared/services.js';

const ok = [
  ['https://www.youtube.com/watch?v=aqz-KE-bpKQ&t=3s', 'youtube', 'https://www.youtube.com/watch?v=aqz-KE-bpKQ'],
  ['youtu.be/aqz-KE-bpKQ?si=x', 'youtube', 'https://www.youtube.com/watch?v=aqz-KE-bpKQ'],
  ['https://www.youtube.com/shorts/aqz-KE-bpKQ', 'youtube', 'https://www.youtube.com/watch?v=aqz-KE-bpKQ'],
  ['https://www.netflix.com/watch/81296027?trackId=1', 'netflix', 'https://www.netflix.com/watch/81296027'],
  ['https://www.netflix.com/id-en/watch/81296027', 'netflix', 'https://www.netflix.com/watch/81296027'],
  ['https://www.disneyplus.com/play/3b1c2f6e-aaaa-bbbb-cccc-1234567890ab', 'disney', 'https://www.disneyplus.com/play/3b1c2f6e-aaaa-bbbb-cccc-1234567890ab'],
  ['https://www.disneyplus.com/id-id/video/3b1c2f6e-aaaa-bbbb', 'disney', 'https://www.disneyplus.com/video/3b1c2f6e-aaaa-bbbb'],
  ['https://www.hotstar.com/id/movies/judul-film/1260012345/watch', 'hotstar', 'https://www.hotstar.com/id/movies/judul-film/1260012345/watch'],
  ['https://www.apps.disneyplus.com/id/shows/loki/1260063451/glorious/1260063452/watch?x=1', 'hotstar', 'https://www.apps.disneyplus.com/id/shows/loki/1260063451/glorious/1260063452/watch'],
  ['https://play.hbomax.com/video/watch/abcd1234-ef/5678abcd-90', 'hbomax', 'https://play.hbomax.com/video/watch/abcd1234-ef/5678abcd-90'],
  ['https://www.primevideo.com/region/fe/detail/0ABCDEFGHIJ123/ref=x', 'prime', 'https://www.primevideo.com/detail/0ABCDEFGHIJ123'],
  ['https://www.vidio.com/watch/123456-judul-video', 'vidio', 'https://www.vidio.com/watch/123456-judul-video'],
  ['https://www.viu.com/ott/id/id/vod/2345/Judul-Drama', 'viu', 'https://www.viu.com/ott/id/id/vod/2345/Judul-Drama'],
];
for (const [input, service, url] of ok) test(`dikenali: ${input}`, () => {
  const v = resolveVideo(input);
  assert.equal(v?.service, service); assert.equal(v.url, url);
  assert.equal(resolveVideo(v.url)?.videoId, v.videoId, 'hasil harus stabil bila diproses ulang');
});
test('episode Hotstar memakai ID terakhir', () => assert.equal(resolveVideo('https://www.apps.disneyplus.com/id/shows/loki/1260063451/glorious/1260063452/watch').videoId, '1260063452'));
for (const bad of ['', null, 5, 'javascript:alert(1)', 'https://evil.com/watch?v=aqz-KE-bpKQ', 'https://www.youtube.com.evil.com/watch?v=aqz-KE-bpKQ', 'https://a:b@www.youtube.com/watch?v=aqz-KE-bpKQ',
  'https://www.youtube.com:8443/watch?v=aqz-KE-bpKQ', 'https://www.youtube.com/watch?v=abc', 'https://www.netflix.com/browse', 'film:sintel', 'https://archive.org/download/x/film.mp4', 'https://www.hotstar.com/id/home', 'data:text/html,x', 'x'.repeat(3000)]) {
  test(`ditolak: ${String(bad).slice(0, 60)}`, () => assert.equal(resolveVideo(bad), null));
}
test('party bisa dimulai dari layanannya saja', () => {
  assert.deepEqual(openService('netflix'), { service: 'netflix', videoId: '', url: 'https://www.netflix.com/browse' });
  assert.deepEqual(openService('youtube'), { service: 'youtube', videoId: '', url: 'https://www.youtube.com/' });
  assert.deepEqual(openService('disney'), { service: 'disney', videoId: '', url: 'https://www.disneyplus.com/home' });
  for (const x of ['apa', undefined, '__proto__']) assert.equal(openService(x), null);
  for (const s of SERVICES) {
    const u = new URL(s.home); assert.equal(u.protocol, 'https:'); assert.ok(s.hosts.includes(u.hostname), s.id);
    if (s.login) { const l = new URL(s.login); assert.equal(l.protocol, 'https:'); assert.ok(s.hosts.includes(l.hostname), `${s.id} login`); }
  }
});
