// Party Netflix dan layanan berbayar lain, tanpa memasang apa pun: jam bersama, hitung mundur, dan panel melayang.
import assert from 'node:assert/strict';
import { SERVICES } from '../../shared/services.js';
import { Suite, sleep, until } from './lib.js';

const s = new Suite('bareng'); s.ignore = [/preload/i];
await s.server(); const br = await s.browser({ map: await s.streaming() });
const tab = async (who, siap) => { const p = s.watch(await (await br.createBrowserContext()).newPage(), who); await siap?.(p); return p; };
const a = await tab('Ayu'), b = await tab('Budi', (p) => p.evaluateOnNewDocument(() => { delete window.documentPictureInPicture; })); // Budi memakai browser tanpa jendela melayang
const teks = (p, sel) => p.$eval(sel, (e) => e.textContent), SHOT = process.env.SHOT;
const klikPiP = (p, sel) => p.$eval(sel, (e) => e.click());
const ketikPiP = async (p, sel, isi) => { await p.$eval(sel, (e) => e.focus()); await p.keyboard.type(isi); };
const klik = (p, sel, isi) => until(`tombol ${isi}`, () => p.$$eval(sel, (l, t) => { const e = l.find((x) => x.textContent.trim() === t && !x.disabled && x.getClientRects().length); if (e) e.dataset.uji = 1; return !!e; }, isi)).then(async () => { await p.click('[data-uji]'); await p.$$eval('[data-uji]', (l) => l.forEach((e) => delete e.dataset.uji)); });
const detik = async (p) => { const t = await teks(p, '.jam-angka'), x = t.split(':').map(Number); return x.length < 2 ? null : x.reduce((n, v) => n * 60 + v, 0); };
let room, w;

await s.step('dua orang mendaftar', () => Promise.all([s.signUp(a, 'Ayu'), s.signUp(b, 'Budi')]));
await s.step('satu klik di /start: Netflix langsung terbuka, sidebar melayang, dan ruangnya jadi tanpa layar perantara', async () => {
  await a.goto(`${s.origin}/start`); assert.equal((await a.$$('#daftar-layanan a')).length, SERVICES.length);
  const film = br.waitForTarget((t) => t.url().startsWith('https://www.netflix.com/')), layang = br.waitForTarget((t) => t.type() === 'page' && t.url() === 'about:blank' && t.browserContext() === a.browserContext());
  await a.click('#daftar-layanan li:nth-child(2) a'); await (await (await film).page()).close(); const j = s.watch(await (await layang).page(), 'langsung');
  await j.waitForSelector('.nb-seats li'); await j.waitForSelector('.layang-nav'); assert.equal(await j.$('.layang-tunggu'), null); assert.equal(await j.$eval('.nb-tutup', (e) => e.offsetWidth), 0); if (SHOT) await j.screenshot({ path: `${SHOT}/langsung.png` });
  assert.match(a.url(), /\/room\/[a-z0-9]{10}$/); assert.equal(await a.$('.bawah'), null); await a.bringToFront(); await klik(a, '.sisi-kosong button', 'Kembalikan ke sini'); await a.waitForSelector('.sisi .nb-seats li'); room = a.url().split('/').at(-1);
  await a.waitForSelector('.nb-seats li'); assert.match(await teks(a, '.bareng-isi h1'), /Netflix/); assert.equal(await teks(a, '.jam-angka'), '0:00'); assert.equal(await a.$('#pemutar iframe'), null);
});
await s.step('teman di Safari/tanpa PiP bergabung lewat link: jendela film kiri + sidebar samping 360 px kanan dengan kontrol putar', async () => {
  await b.goto(`${s.origin}/join/${room}`); await until('undangan', () => b.$('#undangan a.tombol')); assert.equal(await b.$eval('#undangan a.tombol', (e) => e.textContent), 'Ikut party');
  const filmTarget = br.waitForTarget((t) => t.url().startsWith('https://www.netflix.com/') && t.browserContext() === b.browserContext());
  const sampingTarget = br.waitForTarget((t) => t.url().includes(`/room/${room}?sidebar=1`) && t.browserContext() === b.browserContext());
  await b.click('#undangan a.tombol');
  await until('masuk ruang Budi', () => b.url().endsWith(`/room/${room}`));
  const filmWin = await (await filmTarget).page();
  assert.ok(filmWin.url().startsWith('https://www.netflix.com/'), 'jendela film kiri terbuka ke Netflix');
  const sb = s.watch(await (await sampingTarget).page(), 'Budi-sidebar');
  await until('sidebar samping Safari aktif', () => sb.$('.mode-samping .layang-nav'));
  await until('berdua di sidebar Safari', () => sb.$('.nb-seats li + li'));
  await sb.setViewport({ width: 360, height: 760 }); await sleep(120);
  const potongSb = await sb.evaluate(() => [...document.querySelectorAll('.layang-nav, .jam, .nb-top, .nb-form, .nb-tools')].filter((e) => { const r = e.getBoundingClientRect(); return r.bottom > innerHeight + 1 || r.right > innerWidth + 1 || r.left < 0; }).map((e) => e.className));
  assert.deepEqual(potongSb, [], 'sidebar samping 360x760 tidak boleh terpotong');
  await filmWin.close(); await sb.close();
  // Lanjutkan pengujian halaman penuh di tab Budi (sidebar kanan memuat kontrol jam + tombol Ke Netflix & Pisahkan).
  await b.bringToFront(); await until('berdua', () => a.$('.nb-seats li + li'));
  await until('kontrol jam di sidebar kanan Budi', () => b.$('.sisi-samping-kepala .jam-angka'));
  assert.match(await teks(b, '.bareng-isi h1 + p'), /sebelah/); assert.ok(!(await teks(b, '.bareng-isi')).includes('Layangkan'));
});
await s.step('satu klik membuka Netflix dan panel melayang', async () => {
  const film = br.waitForTarget((t) => t.url().startsWith('https://www.netflix.com/')), layang = br.waitForTarget((t) => t.type() === 'page' && t.url() === 'about:blank' && t.browserContext() === a.browserContext());
  await klik(a, '.bareng-isi a', 'Buka Netflix'); await film; w = s.watch(await (await layang).page(), 'melayang'); await w.waitForSelector('.nb-seats li + li'); assert.equal(await a.$('.nb'), null); assert.ok(await a.$('.sisi-kosong'));
  for (const [width, height] of [[268, 446], [300, 560], [360, 680]]) { await w.setViewport({ width, height }); await sleep(150); if (SHOT) await w.screenshot({ path: `${SHOT}/melayang-${width}.png` });
  const potong = await w.evaluate(() => [...document.querySelectorAll('.layang-nav, .jam, .nb-top, .nb-form, .nb-tools, .jam .tombol')].filter((e) => { const r = e.getBoundingClientRect(); return r.bottom > innerHeight + 1 || r.right > innerWidth + 1 || r.left < 0; }).map((e) => e.className)); assert.deepEqual(potong, [], `${width}x${height}`); }
  assert.ok(await w.evaluate(async () => { await document.fonts.ready; return [...document.fonts].some((f) => f.status === 'loaded'); }));
});
await s.step('chat, mic dua arah, dan kamera jalan dari panel melayang', async () => {
  await ketikPiP(w, '.nb-form input', 'siap?'); await w.keyboard.press('Enter'); await until('pesan', () => b.$$eval('.nb-text', (l) => l.some((e) => e.textContent === 'siap?')));
  await klikPiP(w, '.nb-tool:nth-child(1)');
  await until('mic Ayu nyala', () => w.$eval('.nb-tool:nth-child(1)', (e) => e.getAttribute('aria-pressed') === 'true'));
  await until('suara Ayu sampai di Budi (audio terpisah tanpa kamera)', () => b.$eval('.nb-seats li:not(.is-me) audio', (a) => !!a.srcObject?.getAudioTracks().length && !a.muted));
  await b.click('.nb-tool:nth-child(1)');
  await until('suara Budi sampai di Ayu (dua arah)', () => w.$eval('.nb-seats li:not(.is-me) audio', (a) => !!a.srcObject?.getAudioTracks().length && !a.muted));
  await klikPiP(w, '.nb-tool:nth-child(2)'); await until('kamera sendiri', () => w.$eval('.is-me video', (v) => !v.hidden && !v.paused && v.videoWidth > 0)); await until('kamera di Budi', () => b.$eval('.nb-seats li:not(.is-me) video', (v) => !v.hidden && v.videoWidth > 0));
});
await s.step('hitung mundur yang sama, lalu jam berjalan serempak', async () => {
  await klik(w, '.jam button', 'Putar bareng'); await until('hitungan', async () => await w.$('.jam.hitung') && await b.$('.jam.hitung')); const [x, y] = await Promise.all([teks(w, '.jam-angka'), teks(b, '.jam-angka')]); assert.ok(Math.abs(x - y) <= 1, `${x} ${y}`); if (SHOT) await Promise.all([w.screenshot({ path: `${SHOT}/hitung.png` }), b.screenshot({ path: `${SHOT}/hitung-b.png` })]);
  await until('putar sekarang', async () => await teks(w, '.jam-kata') === 'Putar sekarang' && await teks(b, '.jam-kata') === 'Putar sekarang'); await until('berjalan', async () => await detik(b) >= 2); const [p, q] = await Promise.all([detik(w), detik(b)]); assert.ok(Math.abs(p - q) <= 1, `${p} ${q}`); return `beda ${Math.abs(p - q)} dtk`;
});
await s.step('jeda, maju, mundur, dan atur waktu tercatat di chat beserta pelakunya', async () => {
  await klik(b, '.jam button', 'Jeda bareng'); await until('kabar jeda', async () => /^Budi menjeda/.test(await teks(w, '.jam-kata'))); assert.equal(await detik(w), await detik(b));
  await until('notif chat putar & jeda', () => w.$$eval('.nb-sys', (l) => l.some((e) => /^Ayu memutar video/.test(e.textContent)) && l.some((e) => /^Budi menjeda video/.test(e.textContent))));
  await klik(b, '.jam button', '+10d'); await until('notif chat maju', () => w.$$eval('.nb-sys', (l) => l.some((e) => /^Budi memajukan video ke /.test(e.textContent))));
  await klik(b, '.jam button', '-10d'); await until('notif chat mundur', () => w.$$eval('.nb-sys', (l) => l.some((e) => /^Budi memundurkan video ke /.test(e.textContent))));
  for (const [tulis, hasil] of [['1:02:30', '1:02:30'], ['12:30', '12:30']]) { await klik(b, '.jam button', 'Atur waktu'); await b.$eval('.jam-atur input', (e) => { e.value = ''; }); await b.type('.jam-atur input', tulis); await b.keyboard.press('Enter'); await until(hasil, async () => await teks(w, '.jam-angka') === hasil); }
  await klik(b, '.jam button', 'Atur waktu'); await b.$eval('.jam-atur input', (e) => { e.value = ''; }); await b.type('.jam-atur input', 'halo'); await b.keyboard.press('Enter'); assert.equal(await b.$eval('.jam-atur input', (e) => e.getAttribute('aria-invalid')), 'true'); await b.keyboard.press('Escape');
});
await s.step('judul dan link film sampai ke semua orang', async () => {
  await b.type('#film', 'Rumah di Ujung Bukit'); await b.keyboard.press('Enter'); await until('judul', async () => await teks(w, '.nb-title') === 'Rumah di Ujung Bukit' && await teks(a, '.bareng-isi h1') === 'Rumah di Ujung Bukit');
  await b.type('#film', 'https://contoh.com/x'); await b.keyboard.press('Enter'); await until('galat', async () => /tidak menuju video/.test(await teks(b, '.nama-film .galat'))); await b.$eval('#film', (e) => { e.value = ''; }); await b.type('#film', 'https://www.netflix.com/watch/81296027'); await b.keyboard.press('Enter'); await until('link film', () => a.$eval('.bareng-isi a', (e) => e.href === 'https://www.netflix.com/watch/81296027')); assert.equal(await teks(a, '.bareng-isi h1'), 'Rumah di Ujung Bukit');
  await klik(w, '.jam button', 'Putar bareng'); await until('film ber-link juga dihitung', () => b.$('.jam.hitung')); await klik(w, '.jam button', 'Jeda bareng'); await until('batal', async () => !(await b.$('.jam.hitung')));
});
await s.step('isian yang sedang diketik tidak hilang saat orang lain mengganti judul', async () => {
  await a.bringToFront(); await a.type('#film', 'baru setengah'); await b.type('#film', 'Malam Terakhir'); await b.keyboard.press('Enter'); await until('judul baru', async () => await teks(a, '.bareng-isi h1') === 'Malam Terakhir'); assert.deepEqual(await a.evaluate(() => [document.activeElement.id, document.activeElement.value]), ['film', 'baru setengah']);
});
await s.step('kunci host mematikan tombol orang lain', async () => { await klikPiP(w, '.nb-tool:nth-child(3)'); await until('terkunci', () => b.$eval('.jam button', (e) => e.disabled)); assert.equal(await w.$eval('.jam button', (e) => e.disabled), false); await klikPiP(w, '.nb-tool:nth-child(3)'); await until('terbuka', () => b.$eval('.jam button', (e) => !e.disabled)); });
await s.step('panel kembali ke halaman saat jendelanya ditutup', async () => { await klik(a, '.sisi-kosong button', 'Kembalikan ke sini'); await a.waitForSelector('.sisi .nb-seats li + li'); assert.equal(await a.$('.sisi-kosong'), null); await until('kamera tetap jalan', () => a.$eval('.is-me video', (v) => !v.hidden && !v.paused)); assert.equal(await a.$$eval('.nb-text', (l) => l.length), 1); });
await s.step('muat di semua ukuran layar', async () => {
  for (const p of [a, b]) for (const [width, height] of [[1440, 900], [1280, 700], [1000, 760], [768, 1024], [390, 844], [390, 664], [320, 568], [844, 390]]) {
    await p.setViewport({ width, height }); await sleep(120); if (SHOT && p === a) await p.screenshot({ path: `${SHOT}/bareng-${width}x${height}.png` });
    assert.deepEqual(await p.evaluate(() => [...(document.documentElement.scrollWidth > innerWidth ? ['halaman melebar'] : []), ...[...document.querySelectorAll('.bareng-kotak .tombol, .jam, .nb-form, .nb-tools')].filter((e) => { const r = e.getBoundingClientRect(), k = e.closest('.bareng-kotak'); return r.width && (r.right > innerWidth + 1 || r.left < 0 || (r.bottom > innerHeight + 1 && (!k || k.scrollHeight <= k.clientHeight))); }).map((e) => e.className)]), [], `${width}x${height}`);
  } await a.setViewport({ width: 1280, height: 760 });
});
await s.step('keluar dari panel melayang mengakhiri party dan menutup jendelanya', async () => {
  await a.bringToFront(); const layang = br.waitForTarget((t) => t.type() === 'page' && t.url() === 'about:blank' && t.browserContext() === a.browserContext()); await klik(a, '.bareng-isi button', 'Layangkan panel'); w = s.watch(await (await layang).page(), 'melayang2'); await w.waitForSelector('.nb-tool:last-child'); await klikPiP(w, '.nb-tool:last-child');
  await until('panel pulang', async () => w.isClosed() && !(await a.$('.sisi-kosong'))); assert.equal(await a.$eval('.panggung', (e) => getComputedStyle(e).display), 'none'); if (SHOT) await a.screenshot({ path: `${SHOT}/usai.png` });
  await klik(a, '.nb-cover button', 'Kembali ke party'); await a.waitForSelector('.nb-seats li + li'); await until('jam kembali', () => a.$('.jam-angka'));
});
await s.step('panel bisa ditutup dan dibuka lagi di ruang Netflix', async () => {
  await a.bringToFront(); await a.click('.nb-tutup'); assert.equal(await a.$eval('.sisi', (e) => e.offsetWidth), 0); await b.type('.nb-form input', 'halo'); await b.keyboard.press('Enter'); await until('hitungan pesan', () => a.$eval('.buka-sisi b', (e) => !e.hidden && e.textContent === '1')); if (SHOT) await a.screenshot({ path: `${SHOT}/netflix-tutup.png` }); await a.click('.buka-sisi'); assert.ok(await a.$eval('.sisi', (e) => e.offsetWidth > 300));
});
await s.step('layanan lain di Safari/tanpa PiP membuka jendela film kiri + sidebar samping 360 px berdampingan', async () => {
  await b.setViewport({ width: 1280, height: 760 }); await b.bringToFront();
  for (const [i, x] of SERVICES.entries()) {
    if (['youtube', 'netflix'].includes(x.id)) continue;
    await b.goto(`${s.origin}/start`);
    const filmTarget = br.waitForTarget((t) => t.url().startsWith(new URL(x.home).origin) && t.browserContext() === b.browserContext());
    const sbTarget = br.waitForTarget((t) => t.url().includes('?sidebar=1') && t.browserContext() === b.browserContext());
    await b.click(`#daftar-layanan li:nth-child(${i + 1}) a`);
    await until(`masuk ruang ${x.name}`, () => /\/room\/[a-z0-9]{10}$/.test(b.url()));
    const filmWin = await (await filmTarget).page();
    const sb = await (await sbTarget).page();
    await until(x.name, () => sb.$eval('.layang-link', (e, u) => e.href === u, x.home));
    await filmWin.close(); await sb.close();
  }
});
await s.step('alamat pemasangan lama menuju halaman mulai', async () => { await a.goto(`${s.origin}/install`); assert.equal(new URL(a.url()).pathname, '/start'); assert.equal((await fetch(`${s.origin}/download/sebelahan-extension-1.0.0.zip`)).status, 404); });
await s.end();
