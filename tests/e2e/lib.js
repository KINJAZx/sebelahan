import https from 'node:https';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { createApp } from '../../server/index.js';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const CHROME = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PASS = randomBytes(12).toString('base64url'); // sandi acak, hanya hidup selama uji

export async function until(what, fn, ms = 12_000) {
  const end = Date.now() + ms; let last;
  while (Date.now() < end) { try { last = await fn(); if (last) return last; } catch (e) { last = e.message; } await sleep(120); }
  throw new Error(`Tidak tercapai: ${what} (terakhir: ${JSON.stringify(last)})`);
}
const LIMIT = Number(process.env.E2E_LIMIT || 80) * 1000;
export const near = (a, b, tol) => Math.abs(a - b) <= tol;

/** Umpan channel tiruan: satu video yang memang boleh diputar di situs lain, satu Shorts, dan beberapa pengisi. */
const entri = (id, judul, link = 'watch?v=') => `<entry><yt:videoId>${id}</yt:videoId><title>${judul}</title><link rel="alternate" href="https://www.youtube.com/${link}${id}"/><published>2026-12-29T10:00:00+00:00</published><media:statistics views="36142"/></entry>`;
export const umpanTiruan = async (url) => { const n = [...String(url)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7).toString(36).padStart(7, '0').slice(-7);
  return new Response(`<feed><title>Kanal ${n}</title>${String(url).endsWith('UCvA9_f5Lwk-poMynabtrZPg') ? entri('aqz-KE-bpKQ', 'Kelinci &amp; Kupu-kupu') : ''}${entri(`sh_${n}x`, 'Terlalu singkat', 'shorts/')}${[1, 2].map((i) => entri(`v${i}_${n}y`, `Video ${i} dari ${n}, judul yang cukup panjang sampai dua baris penuh dan terpotong`)).join('')}</feed>`); };

export class Suite {
  constructor(name) { this.name = name; this.tmp = mkdtempSync(path.join(tmpdir(), 'nonton-')); this.browsers = []; this.errors = []; this.passed = 0; this.failed = 0;
    // Rangkaian yang macet harus gagal dengan jelas, bukan menggantung.
    setTimeout(() => { console.log(`  GAGAL [${name}] melewati ${LIMIT / 1000} detik`); for (const b of this.browsers) b.process()?.kill('SIGKILL'); process.exit(1); }, LIMIT).unref(); }
  async step(name, fn) {
    const t = Date.now();
    try { let bell; const note = await Promise.race([fn(), new Promise((_, no) => { bell = setTimeout(() => no(new Error('langkah melewati 30 detik')), 30_000); })]).finally(() => clearTimeout(bell)); this.passed++; console.log(`  ok   [${this.name}] ${name}${note ? ` (${note})` : ''} ${Date.now() - t}ms`); }
    catch (e) { this.failed++; console.log(`  GAGAL [${this.name}] ${name}: ${e.message}`);  }
  }
  async server({ env = {}, ...lain } = {}) { this.app = createApp({ env: { MODE_UJI: '1', STUN_URL: 'stun:127.0.0.1:1', ...env }, ambil: umpanTiruan, ...lain }); await this.app.db.q('SELECT 1'); await new Promise((r) => this.app.server.listen(0, r)); this.origin = `http://localhost:${this.app.server.address().port}`; return this.origin; }
  async browser({ map, args = [], ext } = {}) {
    const b = await puppeteer.launch({ executablePath: CHROME, headless: true, protocolTimeout: 15_000, acceptInsecureCerts: true, pipe: true, defaultViewport: { width: 1280, height: 760 }, ...(ext ? { enableExtensions: true } : {}),
      args: [...(process.platform === 'darwin' ? ['--use-angle=metal'] : []), '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--mute-audio', '--disable-features=WebRtcHideLocalIpsWithMdns', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', ...(map ? [`--host-resolver-rules=MAP * 127.0.0.1:${map}, EXCLUDE localhost`] : []), ...args] });
    if (ext) await b.installExtension(ext);
    this.browsers.push(b); return b;
  }
  watch(page, who) {
    page.on('pageerror', (e) => this.errors.push(`${who}: ${e}`));
    page.on('console', (m) => { if (['error', 'warn'].includes(m.type()) && !(this.ignore || []).some((r) => r.test(m.text()))) this.errors.push(`${who} konsol: ${m.text()}`); });
    return page;
  }
  /** Mendaftar lewat formulir sungguhan. */
  async signUp(page, name, next = '/start') {
    await page.goto(`${this.origin}/sign-up?next=${encodeURIComponent(next)}`);
    await page.type('#name', name); await page.type('#email', `${name.toLowerCase()}.${randomBytes(3).toString('hex')}@contoh.test`); await page.type('#password', PASS);
    await page.click('button[type=submit]'); await page.waitForSelector('.kode output');
    await Promise.all([page.waitForNavigation(), page.click('.kode a.tombol')]);
  }
  /** Party dari link, tanpa lewat halaman mulai. */
  async party(page, url) { const id = await page.evaluate(async (url) => (await (await fetch('/api/party', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url }) })).json()).room, url); await page.goto(`${this.origin}/room/${id}`); return id; }
  async end() {
    await Promise.all(this.browsers.map((b) => b.close().catch(() => {}))); await this.app?.stop(); this.fake?.close(); this.fake?.closeAllConnections(); rmSync(this.tmp, { recursive: true, force: true });
    await this.step('tidak ada error di konsol', () => { if (this.errors.length) throw new Error([...new Set(this.errors)].slice(0, 8).join(' | ')); });
    console.log(`[${this.name}] ${this.passed} lulus, ${this.failed} gagal`); process.exitCode = this.failed ? 1 : 0; setTimeout(() => process.exit(), 200).unref();
  }

  /** Tiruan situs streaming: nama hostnya asli, isinya lokal, supaya uji tidak membuka situs aslinya. */
  async streaming() {
    const key = path.join(this.tmp, 'k.pem'), cert = path.join(this.tmp, 'c.pem');
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', cert, '-days', '2', '-subj', '/CN=localhost'], { stdio: 'ignore' });
    this.fake = https.createServer({ key: readFileSync(key), cert: readFileSync(cert) }, (req, res) => res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end('<title>Layanan tiruan</title><h1>Pilih film</h1>'));
    await new Promise((r) => this.fake.listen(0, '127.0.0.1', r)); return this.fake.address().port;
  }
}
