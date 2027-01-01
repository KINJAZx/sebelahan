// Uji E2E Ekstensi MV3 Sebelahan di Chrome sungguhan (--load-extension):
// 1. /start dengan ekstensi aktif -> klik Netflix langsung dialihkan ke beranda Netflix (tanpa layar perantara)
// 2. Di beranda Netflix, tombol [Logo Sebelahan] Create Party muncul tepat di samping tombol (+) pada kartu film
// 3. Klik Create Party -> film langsung terbuka & diputar + sidebar 360px langsung muncul di sisi kanan
// 4. Teman (Budi) gabung lewat /join/<room> -> otomatis buka film & sidebar -> play/pause/maju/mundur sinkron + notif pelaku di chat
import assert from 'node:assert/strict';
import https from 'node:https';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { ROOT, Suite, sleep, until } from './lib.js';

const EXT = path.join(ROOT, 'dist', 'sebelahan-extension');
const s = new Suite('ekstensi');
s.ignore = [/preload|DevTools/i];
await s.server();

// Server HTTPS tiruan Netflix yang memodelkan kartu beranda (seperti gambar pengguna) dan pemutar Cadmium.
const key = path.join(s.tmp, 'nf.key'), cert = path.join(s.tmp, 'nf.crt');
execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', cert, '-days', '2', '-subj', '/CN=www.netflix.com'], { stdio: 'ignore' });
const BROWSE_HTML = `<!doctype html><html lang="id"><head><meta charset="utf-8"><title>Beranda — Netflix</title></head>
<body style="background:#141414;color:#fff;font-family:sans-serif;padding:40px">
  <div class="previewModal--wrapper">
    <img class="previewModal--boxart" alt="Ayah, Aku Mau Cerita" src="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='320' height='180'/>">
    <div class="buttonControls--container" data-uia="mini-modal-controls" style="display:flex;align-items:center;gap:8px;padding:12px">
      <a href="/watch/81296027" data-uia="play-button" aria-label="Putar">▶</a>
      <button type="button" data-uia="add-to-my-list" aria-label="Daftar Saya">+</button>
      <button type="button" aria-label="Suka">👍</button>
    </div>
  </div>
</body></html>`;
const WATCH_HTML = `<!doctype html><html lang="id"><head><meta charset="utf-8"><title>Ayah, Aku Mau Cerita - Netflix</title></head>
<body style="margin:0;background:#000;color:#fff;font-family:sans-serif">
  <div class="watch-video" style="width:100vw;height:100vh">
    <h4 data-uia="video-title">Ayah, Aku Mau Cerita</h4>
    <div id="mock-controls" style="display:flex;gap:8px;padding:8px">
      <button type="button" id="mock-pause">Jeda</button>
      <button type="button" id="mock-play">Putar</button>
      <button type="button" id="mock-fwd">+30d</button>
      <button type="button" id="mock-rew">Ke 10d</button>
    </div>
    <video style="width:100%;height:70vh;background:#111"></video>
  </div>
  <script>
    // Tiruan API Cadmium Netflix agar jembatan MAIN world (netflix-main.js) ikut teruji penuh.
    let playing = true, loading = false, posMs = 5000, lastAt = performance.now();
    const curMs = () => {
      const now = performance.now();
      if (playing && !loading) { posMs = Math.min(3600_000, posMs + (now - lastAt)); }
      lastAt = now;
      return posMs;
    };
    const player = {
      getCurrentTime: () => curMs(),
      getDuration: () => 3600_000,
      isPaused: () => !playing,
      isLoading: () => loading,
      play: () => { curMs(); playing = true; },
      pause: () => { curMs(); playing = false; },
      seek: (ms) => { lastAt = performance.now(); posMs = Math.max(0, ms); },
    };
    document.getElementById('mock-pause').addEventListener('click', () => player.pause());
    document.getElementById('mock-play').addEventListener('click', () => player.play());
    document.getElementById('mock-fwd').addEventListener('click', () => player.seek(player.getCurrentTime() + 30_000));
    document.getElementById('mock-rew').addEventListener('click', () => player.seek(10_000));
    window.__nfMock = { player, setLoading: (v) => { curMs(); loading = !!v; }, get playing() { return playing; }, get pos() { return curMs() / 1000; } };
    window.netflix = {
      appContext: { state: { playerApp: { getAPI: () => ({ videoPlayer: { getAllPlayerSessionIds: () => ['watch-81296027'], getVideoPlayerBySessionId: () => player } }) } } },
    };
  </script>
</body></html>`;

const nfServer = https.createServer({ key: readFileSync(key), cert: readFileSync(cert) }, (req, res) => {
  const p = new URL(req.url, 'https://www.netflix.com').pathname;
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(p.startsWith('/watch/') ? WATCH_HTML : BROWSE_HTML);
});
await new Promise((r) => nfServer.listen(0, '127.0.0.1', r));
const nfPort = nfServer.address().port;

const brA = await s.browser({ map: nfPort, ext: EXT });
const brB = await s.browser({ map: nfPort, ext: EXT });
const a = s.watch((await brA.pages())[0] || await brA.newPage(), 'Ayu');
const b = s.watch((await brB.pages())[0] || await brB.newPage(), 'Budi');

const sidebarFrame = (page) => until('iframe sidebar', () => page.frames().find((f) => f.url().includes('/ext-sidebar') || f.url().includes('/sidebar/sidebar.html')));

let inviteLink = '';

await s.step('dua pengguna mendaftar di Sebelahan (ekstensi terdeteksi)', async () => {
  await Promise.all([s.signUp(a, 'Ayu'), s.signUp(b, 'Budi')]);
  await until('ekstensi aktif di /start', async () => a.evaluate(() => Boolean(document.documentElement.dataset.sebelahanExt)));
  assert.equal(await a.$eval('#pita-ekstensi', (e) => e.hidden), true, 'pita pasang ekstensi disembunyikan bila sudah terpasang');
});

await s.step('klik Netflix di /start langsung dialihkan ke beranda Netflix tanpa kartu perantara', async () => {
  await Promise.all([a.waitForNavigation(), a.click('#daftar-layanan li:nth-child(2) a')]);
  assert.equal(a.url(), 'https://www.netflix.com/browse');
});

await s.step('tombol [Logo Sebelahan] Create Party muncul tepat di samping tombol (+) pada kartu Netflix', async () => {
  await a.waitForSelector('.sbl-create-btn');
  const info = await a.evaluate(() => {
    const add = document.querySelector('[data-uia="add-to-my-list"]');
    const btn = add?.nextElementSibling;
    return {
      isNext: btn?.classList.contains('sbl-create-btn'),
      text: btn?.textContent?.trim(),
      hasIcon: Boolean(btn?.querySelector('img')?.src),
    };
  });
  assert.deepEqual(info, { isNext: true, text: 'Create Party', hasIcon: true });
});

await s.step('Create Party hilang saat masuk pemutar tanpa party dan kembali saat memilih film', async () => {
  await a.evaluate(() => history.pushState(null, '', '/watch/81296027'));
  await a.waitForSelector('.sbl-create-btn', { hidden: true });
  await a.evaluate(() => history.back());
  await a.waitForSelector('.sbl-create-btn', { visible: true });
});

await s.step('klik Create Party -> film langsung terbuka + sidebar 360px muncul menempel di kanan', async () => {
  await Promise.all([a.waitForNavigation(), a.click('.sbl-create-btn')]);
  assert.equal(a.url(), 'https://www.netflix.com/watch/81296027');
  await until('sidebar menempel', () => a.evaluate(() => document.documentElement.classList.contains('sbl-docked') && Boolean(document.getElementById('sbl-sidebar-iframe'))));
  const fA = await sidebarFrame(a);
  assert.ok(fA.url().startsWith(`${s.origin}/ext-sidebar`), `sidebar harus dimuat live dari server (${fA.url()})`);
  await until('Ayu masuk room', () => fA.$('.nb-seats li'));
  assert.equal(await fA.$eval('.nb-title', (e) => e.textContent), 'Ayah, Aku Mau Cerita');
  inviteLink = await fA.evaluate(() => {
    const u = new URL(location.href);
    const base = u.searchParams.get('server') || u.origin;
    return `${base}/join/${u.searchParams.get('room')}`;
  });
  assert.match(inviteLink, /\/join\/[a-z0-9]{10}$/);
});

let bWatch;
await s.step('Budi buka link undangan -> klik Ikut party -> otomatis buka Netflix + sidebar + tersambung', async () => {
  await b.goto(inviteLink);
  await until('tombol Ikut party', () => b.$('#undangan a.tombol'));
  const target = brB.waitForTarget((t) => t.url().startsWith('https://www.netflix.com/watch/81296027'));
  await b.click('#undangan a.tombol');
  bWatch = s.watch(await (await target).page(), 'Budi-Netflix');
  await until('sidebar Budi menempel', () => bWatch.evaluate(() => document.documentElement.classList.contains('sbl-docked')));
  const fA = await sidebarFrame(a);
  const fB = await sidebarFrame(bWatch);
  await until('berdua di sidebar Ayu', () => fA.$('.nb-seats li + li'));
  await until('berdua di sidebar Budi', () => fB.$('.nb-seats li + li'));
});

await s.step('mengetik & menekan sidebar atau glitch pemutar tanpa klik pengguna tidak pernah menjeda/memutar/menggeser video', async () => {
  const fA = await sidebarFrame(a);
  const fB = await sidebarFrame(bWatch);
  await sleep(1500);
  // 1. Mengetik spasi + panah di sidebar dan mengklik area sidebar: video kedua orang harus tetap berputar, tanpa notif putar/jeda.
  await fA.click('.nb-form input');
  await fA.type('.nb-form input', 'halo teman lagi seru banget');
  await a.keyboard.press('ArrowLeft');
  await a.keyboard.press('Space');
  await a.keyboard.press('Enter');
  await until('pesan chat masuk ke Budi', () => fB.$$eval('.nb-text', (l) => l.some((e) => e.textContent.includes('halo teman'))));
  // 2. Buffering/loading sementara di pemutar Ayu tidak boleh menjeda film Budi secara otomatis!
  await a.evaluate(() => window.__nfMock.setLoading(true));
  await sleep(1400);
  assert.equal(await bWatch.evaluate(() => window.__nfMock.playing), true, 'buffering Ayu tidak boleh menjeda Budi');
  await a.evaluate(() => window.__nfMock.setLoading(false));
  // 3. Glitch pemutar lokal (pause/seek liar tanpa klik pengguna pada pemutar): tidak boleh disiarkan ke Budi!
  await a.evaluate(() => window.__nfMock.player.pause());
  await sleep(1800);
  assert.equal(await bWatch.evaluate(() => window.__nfMock.playing), true, 'Budi tidak boleh ikut terjeda oleh glitch tanpa klik pengguna');
  assert.equal(await a.evaluate(() => window.__nfMock.playing), true, 'pemutar Ayu dipulihkan otomatis tanpa mengirim jeda palsu');
  assert.equal(await fB.$$eval('.nb-sys', (l) => l.some((e) => /menjeda|memutar|memajukan|memundurkan/.test(e.textContent))), false, 'tidak boleh ada notif putar/jeda palsu');
});

await s.step('jeda, maju, mundur, dan putar sungguhan dari klik pemutar sinkron + notif pelaku muncul di chat', async () => {
  const fA = await sidebarFrame(a);
  const fB = await sidebarFrame(bWatch);
  // 1. Ayu mengklik Jeda langsung di pemutar Netflix
  await a.click('#mock-pause');
  await until('Budi ikut terjeda', () => bWatch.evaluate(() => !window.__nfMock.playing));
  await until('chat notif Ayu menjeda', () => fB.$$eval('.nb-sys', (l) => l.some((e) => /^Ayu menjeda video/.test(e.textContent))));
  await sleep(1600);
  // 2. Budi mengklik +30d langsung di pemutar Netflix
  await bWatch.click('#mock-fwd');
  await until('Ayu ikut maju', () => a.evaluate(() => window.__nfMock.pos >= 28));
  await until('chat notif Budi memajukan', () => fA.$$eval('.nb-sys', (l) => l.some((e) => /^Budi memajukan video ke /.test(e.textContent))));
  await sleep(2200);
  // 3. Ayu mengklik Ke 10d langsung di pemutar Netflix
  await a.click('#mock-rew');
  await until('Budi ikut mundur', () => bWatch.evaluate(() => window.__nfMock.pos <= 14));
  await until('chat notif Ayu memundurkan', () => fB.$$eval('.nb-sys', (l) => l.some((e) => /^Ayu memundurkan video ke /.test(e.textContent))));
  await sleep(2200);
  // 4. Budi mengklik Putar langsung di pemutar Netflix
  await bWatch.click('#mock-play');
  await until('Ayu ikut berputar', () => a.evaluate(() => window.__nfMock.playing));
  await until('chat notif Budi memutar', () => fA.$$eval('.nb-sys', (l) => l.some((e) => /^Budi memutar video/.test(e.textContent))));
});

await s.step('sidebar bisa disembunyikan, pesan baru dihitung di tombol buka ulang, lalu dibuka lagi', async () => {
  const fA = await sidebarFrame(a);
  const fB = await sidebarFrame(bWatch);
  await fA.click('#sbl-hide');
  await until('sidebar tersembunyi', () => a.evaluate(() => !document.documentElement.classList.contains('sbl-docked') && !document.getElementById('sbl-reopen-btn').hidden));
  await fB.type('.nb-form input', 'mantap banget!');
  await bWatch.keyboard.press('Enter');
  await until('badge pesan baru', () => a.$eval('#sbl-reopen-btn .sbl-badge', (e) => !e.hidden && e.textContent === '1'));
  await a.click('#sbl-reopen-btn');
  await until('sidebar terbuka lagi', () => a.evaluate(() => document.documentElement.classList.contains('sbl-docked')));
  assert.ok(await fA.$$eval('.nb-text', (l) => l.some((e) => e.textContent === 'mantap banget!')));
});

await s.step('kamera dan mikrofon dua arah menyala + ikon ON/OFF tampil + saling melihat dan mendengar di sidebar live', async () => {
  await sleep(300);
  const fA = await sidebarFrame(a);
  const fB = await sidebarFrame(bWatch);
  // Sebelum menyala, setiap peserta wajib menampilkan ikon kamera mati & mic mati.
  const allOff = await fA.evaluate(() => [...document.querySelectorAll('.nb-seats li')].every((li) =>
    li.querySelector('.nb-cam[data-on="false"] svg') && li.querySelector('.nb-mic[data-on="false"] svg')
  ));
  assert.equal(allOff, true, 'ikon kamera & mic mati harus tampil di semua peserta');
  const klikBtn = (frame, label) => frame.$eval(`.nb-tools button[aria-label="${label}"]`, (b) => {
    const r = b.getBoundingClientRect();
    if (!r.width || !r.height) throw new Error(`Tombol ${label} tidak tampak`);
    b.click();
  });
  await Promise.all([
    klikBtn(fA, 'Nyalakan kamera'),
    klikBtn(fA, 'Nyalakan mikrofon'),
    klikBtn(fB, 'Nyalakan kamera'),
    klikBtn(fB, 'Nyalakan mikrofon'),
  ]);
  const bothReady = (frame) => frame.evaluate(() => {
    const items = [...document.querySelectorAll('.nb-seats li')];
    const rects = items.map((li) => li.getBoundingClientRect());
    const vids = items.map((li) => li.querySelector('video'));
    const auds = [...document.querySelectorAll('.nb-seats li:not(.is-me) audio')];
    return items.length === 2
      && items.every((li) => li.querySelector('.nb-cam[data-on="true"] svg') && li.querySelector('.nb-mic[data-on="true"] svg'))
      && rects.every((r) => r.width <= 166)
      && Math.abs(rects[0].width - rects[1].width) <= 1
      && Math.abs(rects[0].height - rects[1].height) <= 1
      && vids.every((v) => v.classList.contains('is-live') && v.videoWidth > 0)
      && auds.length === 1
      && auds[0].srcObject?.getAudioTracks().length === 1;
  });
  await until('Ayu melihat video, ikon ON, & menerima suara Budi', () => bothReady(fA), 12000);
  await until('Budi melihat video, ikon ON, & menerima suara Ayu', () => bothReady(fB), 12000);
});

await s.step('saat host pindah film lain, tamu otomatis dialihkan ke film yang sama', async () => {
  await Promise.all([
    a.goto('https://www.netflix.com/watch/81325328'),
    bWatch.waitForNavigation({ timeout: 12000 }),
  ]);
  await until('Budi otomatis pindah ke film baru', () => bWatch.url() === 'https://www.netflix.com/watch/81325328', 12000);
  await until('sidebar Budi tetap menempel di film baru', () => bWatch.evaluate(() => document.documentElement.classList.contains('sbl-docked')));
});

await s.step('saat peserta kembali ke beranda /browse, party keluar dengan bersih tanpa terjebak redirect', async () => {
  await bWatch.goto('https://www.netflix.com/browse');
  await until('sidebar Budi dilepas di beranda', () => bWatch.evaluate(() => !document.documentElement.classList.contains('sbl-docked') && !document.getElementById('sbl-sidebar-iframe')));
  assert.equal(bWatch.url(), 'https://www.netflix.com/browse');
});

nfServer.close();
nfServer.closeAllConnections();
await s.end();
