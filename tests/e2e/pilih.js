// Party YouTube dari satu klik: beranda video di dalam ruang, lalu sidebar yang bisa ditutup. Pemutarnya YouTube asli (butuh internet).
import assert from 'node:assert/strict';
import { Suite, sleep, until } from './lib.js';

const s = new Suite('pilih'); s.ignore = [/youtube|googlevideo|doubleclick|google\.com|ERR_|postMessage|compute-pressure|Permissions policy|status of 404|preload/i];
await s.server(); const br = await s.browser(), SHOT = process.env.SHOT;
const tab = async (who) => s.watch(await (await br.createBrowserContext()).newPage(), who);
const a = await tab('Ayu'), b = await tab('Budi'), foto = (p, n) => SHOT && p.screenshot({ path: `${SHOT}/${n}.png` });
const lebar = (p) => p.$eval('.sisi', (e) => e.offsetWidth), video = (p) => p.$$eval('.video', (l) => l.length), cari = async (p, t) => { await p.$eval('#cari-video', (e) => { e.value = ''; }); await p.type('#cari-video', t); await p.keyboard.press('Enter'); };

await s.step('dua orang mendaftar', () => Promise.all([s.signUp(a, 'Ayu'), s.signUp(b, 'Budi')]));
await s.step('klik YouTube membuka beranda YouTube + Create Party melayang, lalu bisa buka beranda video di ruang', async () => {
  await a.goto(`${s.origin}/start`); assert.equal(await a.$('input[type=url], #url'), null);
  const yt = br.waitForTarget((t) => t.url().includes('youtube.com') && t.browserContext() === a.browserContext());
  const layang = br.waitForTarget((t) => t.type() === 'page' && t.url() === 'about:blank' && t.browserContext() === a.browserContext());
  await a.click('#daftar-layanan li:first-child a'); await (await (await yt).page()).close();
  const j = s.watch(await (await layang).page(), 'yt-layang'); await j.waitForSelector('.layang-buat'); assert.equal(await j.$eval('.layang-buat', (e) => e.textContent), 'Create Party');
  await j.click('.layang-buat'); await j.waitForSelector('.layang-nav'); await j.waitForSelector('.nb-seats li');
  await a.bringToFront(); await a.click('.sisi-kosong button'); await a.waitForSelector('.bareng-isi button');
  await a.$$eval('.bareng-isi button', (l) => l.find((e) => e.textContent === 'Putar YouTube di sini').click());
  await until('daftar video', async () => await video(a) === 24);
  assert.equal(await lebar(a), 0); assert.equal(await a.$('.panggung iframe'), null); assert.ok(!(await a.$eval('.daftar-video', (e) => e.textContent)).includes('Terlalu singkat')); assert.equal(await a.$eval('.video b', (e) => e.textContent), 'Kelinci & Kupu-kupu');
  await b.goto(a.url().replace('/room/', '/join/')); await until('undangan', () => b.$('#undangan a.tombol'));
  const ytB = br.waitForTarget((t) => t.url().includes('youtube.com') && t.browserContext() === b.browserContext());
  const layangB = br.waitForTarget((t) => t.type() === 'page' && t.url() === 'about:blank' && t.browserContext() === b.browserContext());
  await b.click('#undangan a.tombol'); await (await (await ytB).page()).close(); const jb = await (await layangB).page(); await jb.waitForSelector('.nb-seats li + li'); await jb.close();
  await b.bringToFront(); await b.$$eval('.bareng-isi button', (l) => l.find((e) => e.textContent === 'Putar YouTube di sini').click());
  await until('beranda Budi', () => video(b));
});
await s.step('jenis, tampilkan lagi, dan pencarian', async () => {
  await a.click('.pilih-kotak > .tombol'); await until('bertambah', async () => await video(a) === 48); await a.click('.pilih-jenis button:nth-child(4)'); assert.equal(await video(a), 6);
  await cari(a, 'kelinci'); await until('hasil', async () => await video(a) === 1); assert.match(await a.$eval('.pilih-info[role=status]', (e) => e.textContent), /Cari di YouTube/); assert.equal(await a.$('.pilih-jenis [aria-pressed=true]'), null);
  await cari(a, 'tidakadasamasekali'); await until('kosong', async () => await video(a) === 0); await a.$eval('#cari-video', (e) => { e.value = ''; e.dispatchEvent(new Event('input')); }); await until('kembali', async () => await video(a) === 24); assert.equal(await a.$eval('.pilih-jenis [aria-pressed=true]', (e) => e.textContent), 'Semua');
});
await s.step('beranda muat di semua ukuran, panel tertutup maupun terbuka', async () => {
  for (const [width, height] of [[1440, 900], [1000, 760], [768, 1024], [390, 844], [320, 568], [844, 390]]) for (const buka of [false, true]) {
    await a.setViewport({ width, height }); if (buka) await a.click('.buka-sisi'); await sleep(120); await foto(a, `pilih-${width}-${buka ? 'buka' : 'tutup'}`);
    assert.deepEqual(await a.evaluate((buka) => { const k = document.querySelector('.pilih-kotak'), d = (q) => document.querySelector(q).getBoundingClientRect(); return [document.documentElement.scrollWidth > innerWidth && 'halaman melebar', k.scrollWidth > k.clientWidth && 'kotak melebar', k.clientHeight < 120 && 'kotak terlalu pendek', buka ? d('.nb-tools').bottom > innerHeight + 1 && 'panel terpotong' : d('.buka-sisi').right > innerWidth && 'tombol terpotong'].filter(Boolean); }, buka), [], `${width}x${height} ${buka}`); if (buka) await a.click('.nb-tutup');
  } await a.setViewport({ width: 1280, height: 760 });
});
await s.step('klik video: diputar untuk semua orang dan sidebar muncul', async () => {
  await a.click('.video'); for (const p of [a, b]) { await until('pemutar', () => p.frames().find((f) => f.url().includes('/embed/aqz-KE-bpKQ'))); await until('sidebar', async () => await lebar(p) > 300); assert.equal(await p.$eval('.pilih-kotak', (e) => e.hidden), true); }
  assert.equal(await b.$eval('.nb-title', (e) => e.textContent), 'Kelinci & Kupu-kupu'); await sleep(1500); await foto(a, 'putar-buka');
});
await s.step('sidebar ditutup, pesan baru terhitung, lalu dibuka lagi', async () => {
  const w = () => a.$eval('.panggung', (e) => e.offsetWidth), dulu = await w(); await a.click('.nb-tutup'); assert.equal(await lebar(a), 0); assert.ok(await w() > dulu + 300); assert.ok(await a.evaluate(() => document.activeElement.classList.contains('buka-sisi')));
  await b.type('.nb-form input', 'seru ya'); await b.keyboard.press('Enter'); await until('hitungan', () => a.$eval('.buka-sisi b', (e) => !e.hidden && e.textContent === '1')); await foto(a, 'putar-tutup');
  await a.click('.buka-sisi'); assert.equal(await lebar(a), 360); assert.equal(await a.$eval('.buka-sisi', (e) => e.hidden), true); assert.ok(await a.$$eval('.nb-text', (l) => l.some((e) => e.textContent === 'seru ya')));
});
await s.step('ganti video tanpa menghentikan yang sedang diputar', async () => {
  await a.click('.ganti-video'); assert.ok(await a.$('.panggung iframe')); await a.click('.pilih-kepala .tombol.garis'); assert.equal(await a.$eval('.pilih-kotak', (e) => e.hidden), true);
  await a.click('.nb-tutup'); await a.click('.ganti-video'); await cari(a, 'https://youtu.be/YE7VzlLtp-4'); for (const p of [a, b]) await until('video baru', () => p.frames().find((f) => f.url().includes('/embed/YE7VzlLtp-4'))); assert.equal(await lebar(a), 0, 'sidebar yang sengaja ditutup tetap tertutup'); await a.click('.buka-sisi');
});
await s.step('skrip YouTube macet: dicoba lagi sendiri, dan yang tetap gagal diberi pesan', async () => {
  const p = await tab('Citra'); await s.signUp(p, 'Citra'); let gagal = 1; await p.setRequestInterception(true); p.on('request', (r) => (r.url().includes('/iframe_api') && gagal-- > 0 ? r.abort() : r.continue()));
  await s.party(p, 'https://www.youtube.com/watch?v=aqz-KE-bpKQ'); await until('pulih', () => p.$('.panggung iframe')); gagal = 9; await p.reload(); await until('pesan', () => p.$eval('#pesan', (e) => !e.hidden && /tidak termuat/.test(e.textContent))); gagal = 0; await p.click('#pesan button'); await until('Coba lagi berhasil', () => p.$('.panggung iframe'));
});
await s.step('saat dikunci, hanya host yang bisa memilih', async () => { await a.click('.nb-tool:nth-child(3)'); await until('terkunci', () => b.$eval('.ganti-video', (e) => e.hidden)); assert.equal(await a.$eval('.ganti-video', (e) => e.hidden), false); });
await s.end();
