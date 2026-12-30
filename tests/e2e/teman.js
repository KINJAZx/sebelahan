// Teman, undangan langsung, blokir, dan emotikon di panel. Pemutar YouTube tidak ikut diuji di sini.
import assert from 'node:assert/strict';
import { Suite, sleep, until } from './lib.js';

const s = new Suite('teman'); s.ignore = [/youtube|googlevideo|doubleclick|google\.com|ERR_|postMessage|compute-pressure|Permissions policy|preload/i];
await s.server({ jedaStatus: 300 }); const br = await s.browser();
const tab = async (who) => s.watch(await (await br.createBrowserContext()).newPage(), who);
const [a, b, c] = await Promise.all(['Ayu', 'Budi', 'Citra'].map(tab)), teks = (p, sel) => p.$eval(sel, (e) => e.textContent);
const klik = (p, sel, isi) => until(`tombol ${isi}`, () => p.$$eval(sel, (list, t) => { const e = list.find((x) => x.textContent.trim() === t && !x.disabled && x.getClientRects().length); e?.click(); return !!e; }, isi));
const ada = (p, sel, isi) => until(`"${isi}" di ${sel}`, () => p.$$eval(sel, (l, t) => l.some((e) => e.getClientRects().length && e.textContent.includes(t)), isi));
const SHOT = process.env.SHOT, foto = (p, n) => SHOT && p.screenshot({ path: `${SHOT}/${n}.png` });
let room;

await s.step('tiga orang mendaftar', () => Promise.all([[a, 'Ayu'], [b, 'Budi'], [c, 'Citra']].map(([p, n]) => s.signUp(p, n))));
await s.step('halaman Friends kosong menjelaskan langkahnya', async () => { await a.goto(`${s.origin}/friends`); await ada(a, '.sepi', 'Belum ada teman'); assert.match(await until('link', () => a.$eval('#link', (e) => e.value)), /\/friend\/[a-z0-9]{12}$/); await foto(a, 'teman-kosong'); });
await s.step('link teman: minta, pemberitahuan, terima', async () => {
  const link = await a.$eval('#link', (e) => e.value); await a.goto(`${s.origin}/start`); await b.goto(link); await ada(b, 'h1', 'Ayu mau nonton bareng kamu'); await foto(b, 'teman-link'); await klik(b, 'button', 'Tambah teman'); await ada(b, 'h1', 'Permintaan terkirim');
  await ada(a, '.kabar-kartu', 'Budi mau berteman'); assert.equal(await teks(a, '.lencana'), '1'); await Promise.all([a.waitForNavigation(), klik(a, '.kabar-kartu a', 'Lihat permintaan')]); await ada(a, '#masuk li', 'Budi'); for (const width of [375, 360, 320, 1280]) { await a.setViewport({ width, height: 800 }); await sleep(80); assert.ok(await a.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `permintaan melebar di ${width}`); } await foto(a, 'teman-minta'); await klik(a, '#masuk button', 'Terima'); await ada(a, '#teman li', 'Budi'); await until('online', async () => /Online/.test(await teks(a, '#teman .status'))); assert.equal(await a.$eval('.lencana', (e) => e.hidden), true);
  await ada(b, 'h1', 'Kamu dan Ayu sudah berteman');
});
await s.step('link teman tanpa masuk akun, dan link yang salah', async () => { const p = await tab('tamu'), link = await a.$eval('#link', (e) => e.value); await p.goto(link); await ada(p, 'a', 'Masuk untuk berteman'); await p.goto(`${s.origin}/friend/aaaaaaaaaaaa`); await ada(p, 'h1', 'sudah tidak berlaku'); s.errors = s.errors.filter((x) => !/404/.test(x)); await p.close(); });
await s.step('undang teman dari sidebar, teman bergabung dari pemberitahuan', async () => {
  room = await s.party(a, 'https://www.youtube.com/watch?v=aqz-KE-bpKQ'); await a.waitForSelector('.nb-seats li');
  await a.click('.nb-ajak'); await ada(a, '.nb-teman li', 'Budi'); await foto(a, 'undang'); await klik(a, '.nb-undang', 'Undang'); await ada(a, '.nb-undang', 'Diundang'); await ada(b, '.kabar-kartu', 'Ayu mengajakmu nonton'); await foto(b, 'undangan'); await a.keyboard.press('Escape'); assert.equal(await a.evaluate(() => document.activeElement.className), 'nb-ajak');
  await Promise.all([b.waitForNavigation(), klik(b, '.kabar-kartu a', 'Ikut')]); await Promise.all([b.waitForNavigation(), klik(b, 'a.tombol', 'Ikut party')]); await until('berdua', () => a.$('.nb-seats li + li'));
});
await s.step('emotikon di chat, sendiri tampil besar, teks aneh tetap teks', async () => {
  await a.click('.nb-emobtn'); await until('kisi', () => a.$$eval('.nb-emos button', (l) => l.length === 12 && l[0].getClientRects().length)); await foto(a, 'emotikon'); await a.click('.nb-emos [title=Keren]'); assert.equal(await a.$eval('.nb-form input', (e) => e.value), ':keren:'); assert.equal(await a.evaluate(() => document.activeElement.tagName), 'INPUT'); await a.keyboard.press('Enter');
  await until('besar', () => b.$('.nb-text.is-besar .nb-emo[aria-label=Keren] svg')); await a.type('.nb-form input', '<i>hai</i> :senyum: :entah:'); await a.keyboard.press('Enter'); await until('campur', () => b.$$eval('.nb-text', (l) => l.at(-1).textContent === '<i>hai</i>  :entah:' && !!l.at(-1).querySelector('[aria-label=Senyum]') && !l.at(-1).querySelector('i')));
  await a.$eval('.nb-form input', (e) => { e.value = 'x'.repeat(498); }); await a.click('.nb-emos [title=Senyum]'); assert.equal(await a.$eval('.nb-form input', (e) => e.value.length), 498); await a.$eval('.nb-form input', (e) => { e.value = ''; });
});
await s.step('di layar HP kotak chat, kisi emotikon, dan tombol bawah tetap terlihat', async () => {
  for (const buka of [true, false]) { if (await a.$eval('.nb-emos', (e) => e.hidden) === buka) await a.evaluate(() => document.querySelector('.nb-emobtn').click()); for (const [width, height] of [[390, 844], [390, 800], [390, 664], [360, 640], [320, 568]]) { await a.setViewport({ width, height }); await sleep(100); const lewat = await a.evaluate(() => [...document.querySelectorAll('.nb-form, .nb-tools, .nb-emos, .nb-log')].filter((e) => e.offsetHeight && e.getBoundingClientRect().bottom > innerHeight + 1).map((e) => e.className)); assert.deepEqual(lewat, [], `${width}x${height}, kisi ${buka}`); } }
  await a.setViewport({ width: 1280, height: 800 });
});
await s.step('berteman dari foto orang di party', async () => {
  await c.goto(`${s.origin}/room/${room}`); await until('bertiga', () => a.$$eval('.nb-seats li', (l) => l.length === 3)); const buka = (p, n) => p.click(`[aria-label="Pilihan untuk ${n}"]`); await buka(c, 'Ayu'); await klik(c, '.nb-lembar button', 'Tambah teman'); await ada(c, '.nb-lembar button', 'Permintaan terkirim'); await foto(c, 'orang');
  await ada(a, '.nb-note', 'Citra mau berteman'); await buka(a, 'Citra'); await klik(a, '.nb-lembar button', 'Terima permintaan teman'); await ada(a, '.nb-lembar button', 'Teman'); await ada(c, '.nb-lembar button', 'Teman'); await a.keyboard.press('Escape'); await c.keyboard.press('Escape');
});
await s.step('blokir: Citra keluar, obrolannya berhenti, dan tidak bisa kembali', async () => {
  await a.click('[aria-label="Pilihan untuk Citra"]'); await klik(a, '.nb-lembar button', 'Blokir'); await ada(a, '.nb-lembar p', 'juga akan dikeluarkan'); await klik(a, '.nb-lembar .nb-go', 'Blokir'); await ada(c, '.nb-cover', 'Kamu tidak bisa ikut party ini'); await until('berdua', () => a.$$eval('.nb-seats li', (l) => l.length === 2)); await c.reload(); await ada(c, '.nb-cover', 'Kamu tidak bisa ikut party ini');
  const p = s.watch(await a.browserContext().newPage(), 'Ayu 2'); await p.goto(`${s.origin}/friends`); await ada(p, '#blokir li', 'Citra'); await ada(p, '#teman .status', 'Sedang di party'); await foto(p, 'teman-isi'); for (const width of [1000, 768, 640, 390, 320]) { await p.setViewport({ width, height: 844 }); await sleep(120); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `melebar di ${width}`); } SHOT && await p.screenshot({ path: `${SHOT}/teman-hp.png`, fullPage: true });
  await p.setViewport({ width: 1280, height: 800 }); await klik(p, '#teman button', 'Hapus'); await ada(p, 'dialog h2', 'Hapus Budi dari teman?'); await foto(p, 'teman-yakin'); await klik(p, 'dialog button', 'Hapus teman'); await ada(p, '.sepi', 'Belum ada teman'); await klik(p, '#blokir button', 'Buka blokir'); await until('kosong', () => p.$eval('#blokir', (e) => e.hidden)); await p.close();
});
await s.end();
