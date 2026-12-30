// Masuk dengan Google di browser. Jendela Google-nya ditiru; token dan pemeriksaan server sungguhan.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { Suite, sleep, until } from './lib.js';
import { pemeriksaGoogle } from '../../server/google.js';
import { ambil, PROYEK, token } from '../bantu/token-google.js';

const s = new Suite('google'); s.ignore = [/status of 4\d\d|preload/i];
await s.server({ env: { FIREBASE_PROJECT_ID: PROYEK, FIREBASE_API_KEY: 'kunci-uji' }, google: pemeriksaGoogle(PROYEK, { ambil }) }); const br = await s.browser();
/** Tab baru yang jendela Google-nya memilih `akun`. */
const tab = async (who, akun) => {
  const p = s.watch(await (await br.createBrowserContext()).newPage(), who); p.akun = akun; await p.setRequestInterception(true);
  p.on('request', (r) => { if (!r.url().endsWith('/vendor/firebase-masuk.js')) return r.continue(); r.respond({ contentType: 'text/javascript', body: 'export const siapkan = () => () => window.pilihGoogle();' }); });
  await p.exposeFunction('ambilAkun', () => (typeof p.akun === 'string' ? { code: p.akun } : { token: token(p.akun), email: p.akun.email }));
  await p.evaluateOnNewDocument(() => { window.pilihGoogle = async () => { const a = await window.ambilAkun(); if (a.code) throw Object.assign(new Error(), a); return a; }; }); return p;
};
const saya = (p) => p.evaluate(async () => (await (await fetch('/api/saya')).json()).user), galat = (p) => p.$eval('.google .galat', (e) => e.textContent), PASS = randomBytes(12).toString('base64url');
const pergi = (p, klik) => Promise.all([p.waitForNavigation(), p.click(klik)]);

const langkah = [
  ['daftar dengan Google membawa siluet dan tujuan semula', async () => {
    const p = await tab('baru', { sub: 'e1', email: 'maya@gmail.test', name: 'Maya' }); await p.goto(`${s.origin}/sign-up?next=/friends`); await p.waitForSelector('#siluet label:nth-child(6)'); await p.click('#siluet label:nth-child(5)');
    await pergi(p, '.tombol-google'); assert.equal(new URL(p.url()).pathname, '/friends'); const u = await saya(p); assert.deepEqual([u.name, u.seat, u.password], ['Maya', 4, false]); await p.close();
  }],
  ['jendela ditutup, diblokir, atau domain belum disetujui: penjelasannya tepat', async () => {
    const p = await tab('galat', 'auth/popup-closed-by-user'); await p.goto(`${s.origin}/sign-in`); await p.click('.tombol-google'); await sleep(300); assert.equal(await galat(p), '');
    for (const [kode, kata] of [['auth/popup-blocked', /memblokir/], ['auth/unauthorized-domain', /belum diizinkan/], ['auth/operation-not-allowed', /belum diaktifkan/], ['auth/lain', /Gagal masuk/]]) { p.akun = kode; await p.click('.tombol-google'); await until(kode, async () => kata.test(await galat(p))); }
    await p.close();
  }],
  ['email yang sudah terdaftar: sandi salah, lalu tersambung', async () => {
    await s.app.accounts.register({ email: 'noor@gmail.test', name: 'Noor', password: PASS }); const p = await tab('sambung', { sub: 'e2', email: 'noor@gmail.test' }); await p.goto(`${s.origin}/sign-in?next=/account`); await p.click('.tombol-google'); await p.waitForSelector('#sambung');
    assert.equal(await p.evaluate(() => document.activeElement.tagName), 'H1'); await p.type('#sambung', 'bukan-ini'); await p.click('.formulir .tombol'); await until('ditolak', () => p.$eval('#sambung-g', (e) => /salah/.test(e.textContent)));
    await p.$eval('#sambung', (e) => { e.value = ''; }); await p.type('#sambung', PASS); await pergi(p, '.formulir .tombol'); const u = await saya(p); assert.deepEqual([u.name, u.google, u.password], ['Noor', true, true]); await until('kolom sandi tetap ada', () => p.$('#sandi form')); await p.close();
  }],
  ['tidak tahu sandi lama: dibuang, lalu akun dihapus lewat Google', async () => {
    await s.app.accounts.register({ email: 'theo@gmail.test', name: 'Theo', password: PASS }); const p = await tab('buang', { sub: 'e3', email: 'theo@gmail.test' }); await p.goto(`${s.origin}/sign-in?next=/account`); await p.click('.tombol-google'); await p.waitForSelector('#sambung'); await p.click('summary'); await pergi(p, '.formulir details button');
    await until('halaman akun menyesuaikan', () => p.$eval('#sandi', (e) => /masuk dengan Google/.test(e.textContent))); assert.equal((await saya(p)).password, false); await p.click('#hapus summary');
    p.akun = { sub: 'orang-lain', email: 'x@gmail.test' }; await p.click('#hapus button'); await until('akun lain ditolak', () => p.$eval('#hapus .galat', (e) => /akun Google yang lain/.test(e.textContent)));
    p.akun = { sub: 'e3', email: 'theo@gmail.test' }; await pergi(p, '#hapus button'); assert.equal(new URL(p.url()).pathname, '/'); assert.equal(await saya(p), null); await p.close();
  }],
  ['rapi di 320 px dan 1280 px', async () => {
    const p = await tab('ukuran', 'auth/popup-closed-by-user'); for (const width of [320, 1280]) for (const path of ['/sign-in', '/sign-up']) { await p.setViewport({ width, height: 800 }); await p.goto(s.origin + path); const r = await p.evaluate(() => { const g = document.querySelector('.tombol-google').getBoundingClientRect(), i = document.querySelector('#email').getBoundingClientRect(); return [document.documentElement.scrollWidth <= innerWidth, g.left === i.left && g.width === i.width, g.height >= 44]; }); assert.deepEqual(r, [true, true, true], `${path} ${width}`); } await p.close();
  }],
];
const antre = async () => { while (langkah.length) await s.step(...langkah.shift()); };
await Promise.all([antre(), antre()]);
await s.end();
