import test from 'node:test';
import assert from 'node:assert/strict';
import { bacaUmpan, KANAL, YouTube } from '../../server/youtube.js';

const e = (id, judul, link = 'watch?v=') => `<entry><yt:videoId>${id}</yt:videoId><title>${judul}</title><link href="https://www.youtube.com/${link}${id}"/><published>2026-12-29T10:00:00+00:00</published><media:statistics views="12"/></entry>`;
const umpan = (n, ...x) => `<feed><title>${n}</title>${x.join('')}</feed>`;

test('umpan channel dibaca tanpa Shorts dan tanpa id yang rusak', () => {
  const v = bacaUmpan(umpan('Kanal &amp; Teman', e('aaaaaaaaaaa', 'Satu &quot;dua&quot; &#39;tiga&#39; &#x1F600;'), e('bbbbbbbbbbb', 'Singkat', 'shorts/'), e('rusak', 'X')), 'film');
  assert.deepEqual(v, [{ id: 'aaaaaaaaaaa', judul: 'Satu "dua" \'tiga\' 😀', kanal: 'Kanal & Teman', jenis: 'film', waktu: Date.parse('2026-12-29T10:00:00Z'), lihat: 12 }]); assert.deepEqual(bacaUmpan('bukan xml'), []);
});
test('beranda bergiliran antarchannel, disimpan, dan tahan umpan yang gagal', async () => {
  let t = 1e12, n = 0, mati = false; const ambil = async (u) => { n++; if (mati || u.endsWith('C')) throw new Error('putus'); return new Response(u.endsWith('A') ? umpan('A', e('a1a1a1a1a1a', 'a1'), e('a2a2a2a2a2a', 'a2')) : umpan('B', e('b1b1b1b1b1b', 'b1'))); };
  const y = new YouTube({ ambil, now: () => t, kanal: [['x', 'A'], ['x', 'B'], ['x', 'C']] }), [v] = await Promise.all([y.beranda(), y.beranda()]);
  assert.deepEqual(v.map((x) => x.judul), ['a1', 'b1', 'a2']); assert.equal(n, 3, 'dua permintaan bersamaan hanya memuat sekali'); await y.beranda(); assert.equal(n, 3);
  t += 31 * 60_000; mati = true; assert.equal((await y.beranda()).length, 3); await y.proses; assert.equal((await y.beranda()).length, 3, 'daftar lama tetap dipakai');
});
test('pencarian hanya jalan dengan kunci, hasilnya disimpan, dan galat tidak menjatuhkan', async () => {
  assert.equal(await new YouTube({ ambil: () => assert.fail('tidak boleh meminta') }).cari('kucing'), null);
  let n = 0, url; const y = new YouTube({ key: 'uji', ambil: async (u) => { n++; url = new URL(u); return Response.json({ items: [{ id: { videoId: 'ccccccccccc' }, snippet: { title: 'Kucing &amp; Anjing', channelTitle: 'K', publishedAt: '2026-01-01T00:00:00Z' } }, { id: {}, snippet: {} }] }); } });
  assert.deepEqual((await y.cari('Kucing')).map((v) => v.judul), ['Kucing & Anjing']); await y.cari('kucing'); assert.equal(n, 1); assert.equal(url.searchParams.get('videoEmbeddable'), 'true');
  assert.equal(await new YouTube({ key: 'uji', ambil: async () => new Response('', { status: 403 }) }).cari('x'), null);
});
test('daftar channel tidak berulang dan bentuk id-nya benar', () => { assert.equal(new Set(KANAL.map(([, id]) => id)).size, KANAL.length); for (const [, id] of KANAL) assert.match(id, /^UC[\w-]{22}$/); });
