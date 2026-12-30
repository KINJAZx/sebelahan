// Situs: akun, formulir, tampilan HP, dan ruang YouTube asli (butuh internet).
import assert from 'node:assert/strict';
import { Suite, near, sleep, until } from './lib.js';

const s = new Suite('web');
s.ignore = [/status of 400|youtube|googlevideo|doubleclick|google\.com|ERR_BLOCKED|postMessage|compute-pressure|Permissions policy|401|preload/i];
await s.server(); const br = await s.browser();
const tab = async (who) => s.watch(await (await br.createBrowserContext()).newPage(), who);
const a = await tab('Ayu'), b = await tab('Budi');

await s.step('/start meminta masuk, lalu kembali ke tujuan semula', async () => {
  await a.goto(`${s.origin}/start`); assert.equal(new URL(a.url()).pathname, '/sign-in'); await a.click('[data-bawa]'); await a.waitForSelector('#name'); assert.match(a.url(), /next=%2Fstart/);
});
await s.step('formulir menjelaskan yang kurang', async () => {
  await a.click('button[type=submit]'); assert.equal(await a.$eval('#name-g', (e) => e.textContent), 'Isi namamu.'); await a.type('#name', 'A'); await a.type('#email', 'salah'); await a.type('#password', 'pendek');
  await a.click('button[type=submit]'); await until('galat', () => a.$eval('#email-g', (e) => e.textContent.includes('email'))); assert.equal(await a.evaluate(() => document.activeElement.id), 'email');
});
await s.step('alamat lanjut dari situs lain ditolak', async () => { for (const bad of ['https://evil.example', '//evil.example', '/\\evil.example']) { await b.goto(`${s.origin}/sign-in?next=${encodeURIComponent(bad)}`); assert.equal(await b.evaluate(async () => (await import('/js/api.js')).nextPage()), '/start'); } });
await s.step('dua orang mendaftar', () => Promise.all([s.signUp(a, 'Ayu'), s.signUp(b, 'Budi')]));
await s.step('akun: ganti nama dan tempat duduk', async () => { await b.goto(`${s.origin}/account`); await b.waitForSelector('#duduk label'); await b.click('#duduk label:nth-child(4)'); await b.click('form[data-api="/api/saya"] button'); await until('tersimpan', () => b.$eval('.berhasil', (e) => e.textContent.startsWith('Tersimpan'))); });
await s.step('link Netflix langsung membuka ruang party', async () => { await s.party(a, 'https://www.netflix.com/watch/81296027'); await until('tombol film', () => a.$eval('.bareng-isi a', (e) => e.href === 'https://www.netflix.com/watch/81296027')); });
await s.step('halaman akun rapi di 360 px', async () => {
  await b.setViewport({ width: 360, height: 740 }); for (const path of ['/start', '/account']) { await b.goto(s.origin + path); await sleep(200); assert.ok(await b.evaluate(() => document.documentElement.scrollWidth <= innerWidth), path); } await b.setViewport({ width: 1280, height: 760 });
});
const yt = (p) => until('pemutar YouTube', () => p.frames().find((f) => /youtube\.com\/embed/.test(f.url())));
const now = async (p) => (await yt(p)).evaluate(() => { const v = document.querySelector('video'); return { t: v.currentTime, on: !v.paused, ready: v.readyState }; });
await s.step('ruang YouTube asli: putar, jeda, geser serempak', async () => {
  await s.party(a, 'https://www.youtube.com/watch?v=aqz-KE-bpKQ'); await b.goto(a.url());
  await until('dua orang', () => a.$('.nb-seats li + li')); await yt(a); await yt(b); await sleep(2500);
  const click = async (p) => { const r = await p.$eval('#pemutar', (e) => { const x = e.getBoundingClientRect(); return [x.x + x.width / 2, x.y + x.height / 2]; }); await p.mouse.click(...r); };
  // Klik yang datang sebelum pemutar YouTube siap ditelan begitu saja, jadi klik lagi bila belum bergerak.
  let last = 0; await until('Ayu diputar', async () => { if ((await now(a)).on) return true; if (Date.now() - last > 4000 && (await (await yt(a)).evaluate(() => [-1, 5].includes(document.querySelector('#movie_player').getPlayerState())))) { last = Date.now(); await click(a); } return false; }, 20_000); await sleep(1500);
  // Chrome kadang menahan putar otomatis. Saat itu tombol putar besar harus muncul, dan menekannya harus cukup.
  await until('Budi diputar', async () => { if ((await now(b)).on) return true; if (!(await b.$eval('#main', (e) => e.hidden))) await b.click('#main'); return false; }, 15_000); let gap;
  await until('serempak', async () => { const [x, y] = await Promise.all([now(a), now(b)]); gap = Math.abs(x.t - y.t); return gap < 1.3; }, 15_000);
  // Klik saat video masih memuat dibalik oleh YouTube sendiri, jadi tunggu sampai keduanya tenang 1,5 detik.
  const calm = async (code) => { let since = 0; await until(`tenang ${code}`, async () => { const at = await Promise.all([a, b].map(async (p) => (await yt(p)).evaluate(() => document.querySelector('#movie_player').getPlayerState()))); if (at.some((x) => x !== code)) since = 0; else since ||= Date.now(); return since && Date.now() - since > 1500; }, 15_000); };
  await calm(1); await click(b); await until('jeda bersama', async () => !(await now(a)).on && !(await now(b)).on);
  // API resmi YouTube baru melaporkan geseran setelah video berjalan, jadi putar dulu.
  await calm(2); await click(a); await until('putar lagi', async () => (await now(a)).on && (await now(b)).on, 10_000); await sleep(1600);
  await (await yt(a)).evaluate(() => document.querySelector('#movie_player').seekTo(200)); await until('geser', async () => { const t = (await now(b)).t; return t > 199 && t < 225; }); return `selisih ${gap.toFixed(2)} dtk`;
});
if (process.env.SHOT) { await a.type('.nb-form input', 'Everyone ready?'); await a.keyboard.press('Enter'); await sleep(400); await a.screenshot({ path: `${process.env.SHOT}/ruang.png` }); await b.goto(`${s.origin}/account`); await sleep(400); await b.screenshot({ path: `${process.env.SHOT}/akun.png`, fullPage: true }); await b.goto(`${s.origin}/start`); await sleep(400); await b.screenshot({ path: `${process.env.SHOT}/mulai.png` }); }
await s.step('panel ruang muat di HP', async () => { await a.setViewport({ width: 390, height: 844 }); await sleep(400); assert.ok(await a.evaluate(() => { const r = document.querySelector('.nb-tools').getBoundingClientRect(); return r.bottom <= innerHeight + 1 && document.documentElement.scrollWidth <= innerWidth && document.querySelector('.nb-log').clientHeight >= 60; })); if (process.env.SHOT) await a.screenshot({ path: `${process.env.SHOT}/ruang-hp.png` }); });
await s.step('YouTube gagal sesaat: pulih sendiri sekali, lalu menawarkan Coba lagi', async () => {
  await a.setViewport({ width: 844, height: 390 }); await sleep(300); assert.ok(await a.evaluate(() => { const f = document.getElementById('panggung').getBoundingClientRect(), t = document.querySelector('.nb-tools').getBoundingClientRect(), k = document.querySelector('.nb-frame').getBoundingClientRect(); return f.width > 400 && t.left >= f.right && t.bottom <= innerHeight + 1 && k.width < 120; }), 'HP rebah');
  const galat = () => a.evaluate(() => { const f = document.querySelector('.panggung iframe'); f.dataset.lama = 1; const id = Number(new URL(f.src).searchParams.get('widgetid')); dispatchEvent(new MessageEvent('message', { origin: new URL(f.src).origin, source: f.contentWindow, data: JSON.stringify({ event: 'onError', info: 5, id, channel: 'widget' }) })); });
  const pesan = () => a.$eval('#pesan', (e) => !e.hidden && /gagal memutar/.test(e.textContent)), baru = () => a.evaluate(() => { const f = document.querySelector('.panggung iframe'); return !!f && !f.dataset.lama && document.querySelectorAll('.panggung iframe').length === 1; });
  // YouTube kadang benar-benar gagal di browser uji, jadi pemulihan otomatisnya bisa sudah terpakai.
  await galat(); await until('pulih sendiri', async () => await baru() || await pesan()); if (!(await pesan())) { await sleep(2500); await galat(); }
  await until('pesan', pesan); await a.click('#pesan button'); await until('pemutar baru', async () => await baru() && !(await pesan())); await yt(a);
});
await s.step('video yang dilarang diputar di sini ditonton di YouTube dengan jam bersama', async () => {
  const galat = (info) => a.evaluate((info) => { const f = document.querySelector('.panggung iframe'), u = new URL(f.src); dispatchEvent(new MessageEvent('message', { origin: u.origin, source: f.contentWindow, data: JSON.stringify({ event: 'onError', info, id: Number(u.searchParams.get('widgetid')), channel: 'widget' }) })); }, info);
  await galat(100); await until('video dihapus', () => a.$eval('#pesan :is(a, button)', (e) => e.textContent === 'Pilih video lain')); await galat(150); await until('tombol', () => a.$('#pesan button')); await a.click('#pesan button');
  await until('jam bersama', () => a.$eval('.bareng-isi a', (e) => e.textContent === 'Buka YouTube' && /youtube\.com\/watch/.test(e.href))); assert.equal(await a.$('.panggung iframe'), null); await until('jam terisi', () => a.$eval('.jam-angka', (e) => /^\d+:\d\d/.test(e.textContent)));
});
await s.end();
