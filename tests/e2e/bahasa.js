// Pilihan bahasa memakai Google Translate sungguhan (butuh internet).
import assert from 'node:assert/strict';
import { Suite, sleep, until } from './lib.js';

const s = new Suite('bahasa'); s.ignore = [/preload/i];
await s.server(); const br = await s.browser();
const tab = async (who) => { const p = s.watch(await (await br.createBrowserContext()).newPage(), who); p.luar = []; p.on('request', (r) => { if (/^https?:/.test(r.url()) && !r.url().startsWith(s.origin)) p.luar.push(r.url()); }); return p; };
const pilih = async (p, cari) => { await p.click('.atas [data-bahasa]'); await p.waitForSelector('.bahasa[open]'); await p.type('#cari-bahasa', cari); await Promise.all([p.waitForNavigation(), p.click('.bahasa li:not([hidden]) button')]); };
const jadi = (p, kelas) => until(`diterjemahkan ${kelas}`, () => p.evaluate((k) => document.documentElement.classList.contains(k), kelas), 20_000);
const p = await tab('utama');
await s.step('sebelum memilih, tidak ada yang dikirim ke Google', async () => { await p.goto(s.origin); await sleep(800); await p.click('.atas [data-bahasa]'); await p.waitForSelector('.bahasa[open]'); assert.ok(await p.$$eval('.bahasa li', (x) => x.length) >= 249); await p.keyboard.press('Escape'); assert.equal(await p.$('.bahasa[open]'), null); assert.deepEqual(p.luar, []); });
await s.step('Inggris: teks berganti, nama produk dan nama orang tetap', async () => {
  await pilih(p, 'inggris'); await jadi(p, 'translated-ltr'); await until('judul', async () => !(await p.$eval('h1', (e) => e.textContent)).includes('Beda'));
  assert.equal(await p.$eval('.merek', (e) => e.textContent.trim()), 'Sebelahan'); assert.deepEqual(await p.$$eval('#deret .label b', (x) => x.map((e) => e.textContent)), ['Raka', 'Nisa', 'Mira', 'Bimo', 'Mochi']);
  assert.deepEqual(await p.evaluate(() => [document.documentElement.scrollWidth - innerWidth, document.querySelector('.atas').getBoundingClientRect().top + scrollY]), [0, 0]);
});
await s.step('bahasa ikut ke halaman lain, dan pesan galat ikut diterjemahkan', async () => {
  await p.goto(`${s.origin}/sign-in`); await jadi(p, 'translated-ltr'); await p.click('form .tombol'); await until('galat', async () => { const t = await p.$eval('#email-g', (e) => e.textContent); return t && !/Isi/.test(t); });
});
await s.step('kode pemulihan tidak diubah', async () => {
  await p.goto(`${s.origin}/sign-up`); await jadi(p, 'translated-ltr'); await p.type('#name', 'Rosa'); await p.type('#email', `rosa.${Date.now()}@contoh.test`); await p.type('#password', Math.random().toString(36).slice(2) + 'Xy7'); await p.click('form .tombol'); await p.waitForSelector('.kode output'); await sleep(1500);
  assert.match(await p.$eval('.kode output', (e) => e.textContent), /^(\w{4}-){3}\w{4}$/); assert.ok(!(await p.$eval('.kode h1', (e) => e.textContent)).includes('Simpan'));
});
await s.step('kembali ke Indonesia mematikan Google Translate', async () => { await pilih(p, 'indonesia'); await sleep(800); p.luar.length = 0; await p.goto(`${s.origin}/help`); await sleep(800); assert.equal(await p.$eval('h1', (e) => e.textContent), 'Bantuan'); assert.deepEqual(p.luar, []); });
await s.step('Arab membalik tata letak dan muat di HP kecil', async () => {
  const q = await tab('arab'); await q.setViewport({ width: 360, height: 740 }); await q.goto(s.origin); await pilih(q, 'arab'); await jadi(q, 'translated-rtl'); await sleep(800);
  assert.ok(await q.evaluate(() => document.documentElement.dir === 'rtl' && document.documentElement.scrollWidth <= innerWidth && document.querySelector('.merek').getBoundingClientRect().left > innerWidth / 2)); await q.close();
});
await s.end();
