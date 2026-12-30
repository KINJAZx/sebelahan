// Beranda dan halaman umum: jendela film, judul, logo, panel contoh, siluet, dan HP kecil.
import assert from 'node:assert/strict';
import { Suite, sleep, until } from './lib.js';

const s = new Suite('beranda'); s.ignore = [/preload/i];
await s.server(); const br = await s.browser();
const tab = async (who, [width, height] = [1280, 800]) => { const p = s.watch(await (await br.createBrowserContext()).newPage(), who); await p.setViewport({ width, height }); return p; };
const buka = async (who, size) => { const p = await tab(who, size); await p.goto(s.origin); await until('jendela', () => p.$('button.jendela:nth-child(3)')); return p; };
const waktu = (p) => p.$$eval('#deret .label span', (x) => x.map((e) => e.textContent));
const kabar = (p) => p.$eval('#kabar', (e) => e.textContent);

const langkah = [
  ['semua halaman umum rapi di 320 dan 360 px', async () => {
    const p = await tab('HP');
    for (const path of ['/', '/sign-in', '/sign-up', '/reset-password', '/help', '/privacy']) {
      await p.setViewport({ width: 360, height: 740 }); await p.goto(s.origin + path);
      for (const width of [360, 320]) { await p.setViewport({ width, height: 740 }); await sleep(120); const w = await p.evaluate(() => document.documentElement.scrollWidth); assert.ok(w <= width, `${path} ${width}px: ${w}`); }
      assert.equal(await p.$$eval('h1', (x) => x.length), 1, path); assert.ok(!(await p.content()).includes('{{'), `${path}: nama produk belum terisi`);
    }
    await p.close();
  }],
  ['alamat yang salah menampilkan halaman 404 yang utuh', async () => {
    // Tidak lewat tab(): 404 untuk alamatnya sendiri memang tercatat di konsol. Yang lain tidak boleh.
    const p = await (await br.createBrowserContext()).newPage(), bad = []; p.on('response', (r) => { if (r.status() >= 400) bad.push(new URL(r.url()).pathname); });
    await p.setViewport({ width: 320, height: 740 }); await p.goto(`${s.origin}/tidak-ada`); assert.match(await p.$eval('h1', (e) => e.textContent), /tidak ada/); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); assert.deepEqual(bad, ['/tidak-ada']); await p.close();
  }],
  ['menekan satu jendela menjeda semuanya, menekan lagi melanjutkan', async () => {
    const p = await buka('jeda'); await sleep(2600); await p.click('button.jendela:nth-child(2)'); assert.match(await kabar(p), /Nisa menjeda film/); await sleep(150);
    const a = await waktu(p); assert.equal(new Set(a).size, 1, a.join()); await sleep(1300); assert.deepEqual(await waktu(p), a); assert.equal(await p.$$eval('.jendela.jeda', (x) => x.length), a.length);
    await p.click('button.jendela:nth-child(1)'); await until('jalan lagi', async () => (await waktu(p))[0] !== a[0]); await p.close();
  }],
  ['jendela yang diseret terlambat, lalu tersambung setelah dilepas', async () => {
    const p = await buka('seret'); await sleep(2600); const box = await (await p.$('button.jendela:nth-child(4)')).boundingBox(), x = box.x + box.width / 2, y = box.y + 60;
    await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x - 40, y, { steps: 4 }); await p.mouse.move(x - 95, y, { steps: 4 }); await sleep(200);
    assert.match(await kabar(p), /Bimo tertinggal 3 detik/); assert.equal((await waktu(p))[3], '−3 dtk'); assert.equal(await p.$$eval('.telat', (e) => e.length), 1);
    await p.mouse.up(); await until('tersambung', async () => !(await p.$('.telat')) && !(await p.$eval('button.jendela:nth-child(4)', (e) => e.style.transform)), 4000); assert.equal(new Set(await waktu(p)).size, 1); assert.equal(await p.$('.jendela.jeda'), null, 'menyeret tidak ikut menjeda');
    await p.focus('button.jendela:nth-child(1)'); await p.keyboard.press('ArrowLeft'); await p.keyboard.press('ArrowLeft'); await sleep(100); assert.match(await kabar(p), /Raka tertinggal 2 detik/); await until('kembali sendiri', async () => !(await p.$('.telat')), 5000); await p.close();
  }],
  ['semua bagian berbagi satu tepi kiri dan kanan, petak sederet sama besar', async () => {
    const p = await tab('ukuran');
    for (const [width, height] of [[1920, 1080], [1440, 900], [1024, 768], [820, 1180], [390, 844], [320, 640]]) {
      await p.setViewport({ width, height }); await p.goto(s.origin); await until('jendela', () => p.$('button.jendela:nth-child(3)')); await sleep(700);
      const r = await p.evaluate(() => {
        const k = (q) => [...document.querySelectorAll(q)].map((e) => e.getBoundingClientRect()), bulat = (x) => [...new Set(x.map((n) => Math.round(n)))];
        const isi = k('.atas .wadah, .hero h1, .hero-ajak, #deret, .kepala-bagian, #petak-logo, .langkah, .coba-isi, .tanya, .ajakan, #bangku, .bawah .wadah');
        return { kiri: bulat(isi.map((e) => e.left)), kanan: bulat(k('.atas .wadah, #deret, .kepala-bagian, #petak-logo, .langkah, .coba-isi, .tanya, #bangku').map((e) => e.right)), logo: bulat(k('#petak-logo a').flatMap((e) => [Math.round(e.width) * 1000 + Math.round(e.height)])).length, petak: bulat(k('.petak').map((e) => Math.round(e.width) * 1000 + Math.round(e.height))).length,
          orang: (() => { const w = document.querySelector('#contoh .nb-seats'), r = w.getBoundingClientRect(); return w.scrollWidth <= w.clientWidth && w.scrollHeight <= w.clientHeight && [...w.children].every((e) => e.getBoundingClientRect().right <= r.right + 1); })(),
          potong: [...document.querySelectorAll('.deret .label b, .deret .label span, .petak p, .petak b, .nb-title, .nb-name, .tombol, h1, h2, h3')].filter((e) => e.offsetWidth && !e.closest('.telat') && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline').map((e) => e.textContent) };
      });
      assert.equal(r.kiri.length, 1, `${width}px tepi kiri ${r.kiri}`); assert.equal(r.kanan.length, 1, `${width}px tepi kanan ${r.kanan}`); assert.equal(r.logo, 1, `${width}px petak logo`); assert.equal(r.petak, 1, `${width}px petak langkah`); assert.ok(r.orang, `${width}px orang di panel terpotong`); assert.deepEqual(r.potong, [], `${width}px terpotong`);
    }
    await p.close();
  }],
  ['delapan logo layanan tampil dan punya nama', async () => {
    const p = await buka('logo'); const all = await p.$$eval('#petak-logo img', async (x) => { await Promise.all(x.map((i) => i.decode())); return x.map((i) => [i.alt, i.naturalWidth > 0]); });
    assert.equal(all.length, 8); for (const [alt, ok] of all) { assert.match(alt, /^Mulai party di \w/); assert.ok(ok, alt); } await p.close();
  }],
  ['panel contoh: reaksi, obrolan, kamera, kunci, keluar, dan duduk lagi', async () => {
    const p = await buka('contoh'); await p.$eval('#contoh', (e) => e.scrollIntoView({ block: 'center' })); await p.click('#contoh .nb-reacts button:nth-child(4)'); await until('popcorn', () => p.$('#contoh .is-me .nb-pop svg')); await until('dibalas', () => p.$('#contoh li:not(.is-me) .nb-pop svg'));
    await p.type('#contoh .nb-form input', 'halo semua'); await p.keyboard.press('Enter'); await until('pesan', () => p.$eval('#contoh .nb-log', (e) => e.textContent.includes('halo semua'))); const n = await p.$$eval('#contoh .nb-text', (x) => x.length); await until('balasan', async () => await p.$$eval('#contoh .nb-text', (x) => x.length) > n);
    await until('kamera Noor', () => p.$eval('#contoh li:nth-child(2) video', (v) => v.videoWidth > 0 && !v.paused)); await p.click('#contoh .nb-tool:nth-child(2)'); await until('kameraku', () => p.$eval('#contoh .is-me video', (v) => !v.hidden && v.videoWidth > 0));
    await p.click('#contoh .nb-tool:nth-child(3)'); await until('terkunci', () => p.$eval('#contoh .nb-tool:nth-child(3)', (e) => e.getAttribute('aria-pressed') === 'true'));
    await p.click('#contoh .nb-tool:nth-child(4)'); await until('keluar', () => p.$eval('#contoh .nb-cover', (e) => !e.hidden)); await p.click('#contoh .nb-go'); await until('duduk lagi', () => p.$eval('#contoh .nb-cover', (e) => e.hidden));
    const tools = await p.evaluate(() => document.querySelector('#contoh .nb-tools').getBoundingClientRect().bottom - document.querySelector('#contoh').getBoundingClientRect().bottom); assert.ok(tools <= 1, `tombol terpotong ${tools}px`); await p.close();
  }],
  ['siluet yang dipilih saat mendaftar duduk di jendela dan tersimpan', async () => {
    const p = await tab('Siluet'); await p.goto(`${s.origin}/sign-up`); await until('pilihan', () => p.$('#siluet label:nth-child(6)')); const lama = await p.$eval('#sebelah .jendela:last-child .penonton', (e) => e.innerHTML); await p.click('#siluet label:nth-child(5)'); await until('duduk', async () => (await p.$eval('#sebelah .jendela:last-child .penonton', (e) => e.innerHTML)) !== lama);
    await p.type('#name', 'Dewi'); await p.type('#email', `dewi.${Date.now()}@contoh.test`); await p.type('#password', Math.random().toString(36).slice(2) + 'Xy7'); await p.click('button[type=submit]'); await until('kode', () => p.$('.kode output')); assert.equal(await p.evaluate(async () => (await (await fetch('/api/saya')).json()).user.seat), 4); await p.close();
  }],
  ['gerak dikurangi: film diam sampai diputar', async () => {
    const p = await tab('tenang'); await p.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]); await p.goto(s.origin); await until('siap', () => p.$('.jendela.jeda')); const a = await waktu(p); await sleep(1300); assert.deepEqual(await waktu(p), a); assert.equal(await p.$('.telat'), null);
    await p.click('button.jendela:nth-child(1)'); await until('jalan', async () => (await waktu(p))[0] !== a[0]); await p.close();
  }],
];
// Tiap langkah punya tab sendiri, jadi dua berjalan bersamaan.
const antre = async () => { while (langkah.length) await s.step(...langkah.shift()); };
await Promise.all([antre(), antre()]);
await s.end();
