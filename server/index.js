import { MEREK } from '../shared/merek.js';
import { resolveVideo } from '../shared/services.js';
import { gzip } from 'node:zlib';
import { promisify } from 'node:util';
import http from 'node:http';
import { createHmac } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { WebSocketServer } from 'ws';
import { PartyError } from './rooms.js';
import { Db, hilang } from './db.js';
import { Pos } from './pos.js';
import { Ruang } from './ruang.js';
import { Accounts, AccountError } from './accounts.js';
import { Friends } from './friends.js';
import { Kabar } from './kabar.js';
import { YouTube } from './youtube.js';
import { firebaseConfig, pemeriksaGoogle } from './google.js';
import { DistributedLimiter, MemoryLimiter, sameSecret, secLog } from './security.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml',
  '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.sh': 'text/plain; charset=utf-8', '.mp4': 'video/mp4', '.webmanifest': 'application/manifest+json', '.zip': 'application/zip',
};
// [alamat, berkas, wajib masuk]
const PAGES = [
  [/^\/$/, 'index.html'], [/^\/sign-in$/, 'masuk.html'], [/^\/sign-up$/, 'daftar.html'], [/^\/reset-password$/, 'lupa-sandi.html'], [/^\/account$/, 'akun.html', true],
  [/^\/start$/, 'mulai.html', true], [/^\/extension$/, 'ekstensi.html'], [/^\/help$/, 'bantuan.html'], [/^\/privacy$/, 'privasi.html'],
  [/^\/friends$/, 'teman.html', true], [/^\/friend\/[a-z0-9]{12}$/, 'teman-link.html'],
  [/^\/join\/[a-z0-9]{10}$/, 'gabung.html'], [/^\/room\/[a-z0-9]{10}$/, 'ruang.html', true],
];
const COOKIE = 'sesi';
const CSP = [
  "default-src 'self'", "script-src 'self' https://www.youtube.com", "style-src 'self'", "img-src 'self' data: https://i.ytimg.com",
  "media-src 'self' blob:", 'frame-src https://www.youtube.com https://www.youtube-nocookie.com',
  "connect-src 'self' ws: wss:", "font-src 'self'", "object-src 'none'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'",
].join('; ');
// Setelah pengguna memilih bahasa, Google Translate perlu memuat skripnya dan menulis gaya ke halaman.
const G = 'https://translate.google.com https://translate.googleapis.com https://translate-pa.googleapis.com', LONGGAR = {
  'script-src': `${G} https://www.gstatic.com`, 'style-src': "'unsafe-inline' https://www.gstatic.com https://translate.googleapis.com", 'connect-src': G,
  // Google memuat bingkai kosong dari alamat halaman ini sendiri, dan di http memakai gambar http.
  'img-src': 'translate.google.com translate.googleapis.com www.gstatic.com fonts.gstatic.com www.google.com', 'frame-src': "'self' https://translate.google.com",
};
const longgarkan = (csp, izin) => csp.split('; ').map((d) => (izin[d.split(' ')[0]] ? `${d} ${izin[d.split(' ')[0]]}` : d)).join('; ');
const CSP_TERJEMAH = longgarkan(CSP.replace("frame-ancestors 'none'", "frame-ancestors 'self'"), LONGGAR);
const EXT_VERSION = '1.1.6';
const EXT_PROVIDERS = [
  'https://www.netflix.com', 'https://www.youtube.com', 'https://m.youtube.com', 'https://music.youtube.com',
  'https://www.disneyplus.com', 'https://www.hotstar.com', 'https://www.apps.disneyplus.com', 'https://apps.disneyplus.com',
  'https://play.hbomax.com', 'https://play.max.com', 'https://www.primevideo.com', 'https://www.vidio.com', 'https://www.viu.com',
];
// Jendela pilih akun Google hanya dibuka dari halaman-halaman ini.
const PAKAI_GOOGLE = ['/sign-in', '/sign-up', '/account'], izinGoogle = (fb) => ({ 'script-src': 'https://apis.google.com', 'frame-src': `https://${fb.authDomain}`, 'connect-src': 'https://identitytoolkit.googleapis.com https://securetoken.googleapis.com' });
const attr = (s) => s.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');
const terjemah = (req) => /(?:^|;\s*)googtrans=(?:\/|%2F)id(?:\/|%2F)[\w-]{2,12}(?:;|$)/i.test(req.headers.cookie || '');

export function stunServers(env = process.env) {
  return [{ urls: (env.STUN_URL || 'stun:stun.cloudflare.com:3478,stun:stun.l.google.com:19302').split(',') }];
}

export function iceServers(env = process.env, now = Date.now()) {
  const list = [{ urls: (env.STUN_URL || 'stun:stun.l.google.com:19302,stun:stun1.l.google.com:19302,stun:stun.cloudflare.com:3478').split(',') }];
  if (env.TURN_URL && env.TURN_SECRET) {
    const username = `${Math.floor(now / 1000) + 6 * 3600}:nonton`;
    list.push({ urls: env.TURN_URL.split(','), username, credential: createHmac('sha1', env.TURN_SECRET).update(username).digest('base64') });
  } else if (env.TURN_URL && env.TURN_USER && env.TURN_PASS) {
    list.push({ urls: env.TURN_URL.split(','), username: env.TURN_USER, credential: env.TURN_PASS });
  }
  return list;
}

const turnCache = { key: '', at: 0, list: null };
async function resolveIceServers(env = process.env, now = Date.now()) {
  const base = iceServers(env, now);
  const cfKey = env.CF_TURN_KEY_ID && env.CF_TURN_API_TOKEN ? `cf:${env.CF_TURN_KEY_ID}` : '';
  const metKey = env.METERED_APP_NAME && env.METERED_API_KEY ? `met:${env.METERED_APP_NAME}` : '';
  const cacheKey = `${cfKey}|${metKey}`;
  if (!cfKey && !metKey) return base;
  // Cache pendek (30 menit) & TTL TURN 1 jam agar kredensial cepat kedaluwarsa bila sempat bocor.
  if (turnCache.key === cacheKey && turnCache.list && now - turnCache.at < 30 * 60 * 1000) {
    const stunOnly = [{ urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302'] }];
    return [...stunOnly, ...turnCache.list];
  }
  const extra = [];
  if (cfKey) {
    try {
      const r = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(env.CF_TURN_KEY_ID)}/credentials/generate-ice-servers`, {
        method: 'POST',
        headers: { authorization: `Bearer ${env.CF_TURN_API_TOKEN}`, 'content-type': 'application/json' },
        body: JSON.stringify({ ttl: 3600 }),
        signal: AbortSignal.timeout(4000),
      });
      if (r.ok) {
        const d = await r.json();
        const raw = Array.isArray(d.iceServers) ? d.iceServers : (d.iceServers ? [d.iceServers] : []);
        // Saring URL TURN Cloudflare agar ringkas dan cepat di Safari WebKit (tanpa duplikasi STUN yang memperlambat ICE).
        for (const entry of raw) {
          const urls = (Array.isArray(entry?.urls) ? entry.urls : [entry?.urls]).filter(Boolean);
          const turnUrls = urls.filter((u) => /^turns?:/i.test(u));
          if (turnUrls.length && entry.username && entry.credential) {
            const preferred = turnUrls.filter((u) => /:(3478|5349|443)\b/.test(u) && !/^turn:[^?]*:443\?transport=udp/i.test(u));
            extra.push({ urls: preferred.length ? preferred : turnUrls.slice(0, 4), username: entry.username, credential: entry.credential });
          }
        }
      }
    } catch { /* fallback ke STUN/TURN lain */ }
  }
  if (metKey) {
    try {
      const r = await fetch(`https://${encodeURIComponent(env.METERED_APP_NAME)}.metered.live/api/v1/turn/credentials?apiKey=${encodeURIComponent(env.METERED_API_KEY)}`, {
        signal: AbortSignal.timeout(4000),
      });
      if (r.ok) {
        const d = await r.json();
        if (Array.isArray(d)) extra.push(...d.filter((x) => x?.username && x?.credential));
      }
    } catch { /* fallback ke STUN/TURN lain */ }
  }
  if (extra.length) { turnCache.key = cacheKey; turnCache.at = now; turnCache.list = extra; }
  // Bila TURN aktif, cukup 1 STUN bersih + relay TURN agar negosiasi ICE Safari/Chrome tidak lambat.
  const stunOnly = extra.length ? [{ urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302'] }] : base;
  return [...stunOnly, ...extra];
}

class Bucket {
  constructor(size, perSec) { Object.assign(this, { size, perSec, tokens: size, at: Date.now() }); }
  take(cost = 1) {
    const now = Date.now();
    this.tokens = Math.min(this.size, this.tokens + ((now - this.at) / 1000) * this.perSec);
    this.at = now;
    if (this.tokens < cost) return false;
    this.tokens -= cost;
    return true;
  }
}

/** `pindah`: umur soket sebelum diminta berpindah, untuk tempat yang memutus koneksi lama (Vercel: 5 menit). */
export function createApp({ env = process.env, now = Date.now, log = console, google, jedaStatus, ambil, scryptSemaphore, pindah = env.VERCEL ? 250_000 : 0,
  db = new Db({ url: env.DATABASE_URL, langsung: env.DATABASE_URL_UNPOOLED || env.DATABASE_URL, dir: env.DATA_DIR, vercel: !!env.VERCEL }) } = {}) {
  const accounts = new Accounts(db, { now, ...(scryptSemaphore ? { scryptSemaphore } : {}) }), friends = new Friends(db, { now }), pos = new Pos({ db, now, log }), ruang = new Ruang({ db, pos, now }), kabar = new Kabar({ db, pos, friends, ruang, now, jeda: jedaStatus });
  const firebase = firebaseConfig(env); google ||= firebase && pemeriksaGoogle(firebase.projectId);
  const youtube = new YouTube({ key: env.YOUTUBE_API_KEY, ambil });
  const secure = (env.PUBLIC_URL || '').startsWith('https:');
  const originSecret = (env.ORIGIN_SECRET || '').trim();
  const requireOrigin = secure || !!env.VERCEL || env.REQUIRE_ORIGIN === '1';
  const maxWsPerIp = Number(env.MAX_WS_PER_IP) || (env.MODE_UJI ? 60 : 12);
  const wsAuthTimeoutMs = Number(env.WS_AUTH_TIMEOUT_MS) || 10_000;
  const memLimiter = new MemoryLimiter({ maxKeys: Number(env.MAX_RATE_KEYS) || 10_000, now });
  const distLimiter = new DistributedLimiter({ db, now });
  const allow = (key, size, perSec) => memLimiter.take(key, size, perSec).ok;
  const allowDist = async (key, limit, windowMs, res) => {
    const r = await distLimiter.take(key, limit, windowMs);
    if (!r.ok && res) res.setHeader('retry-after', String(r.retryAfter));
    return r.ok;
  };
  const originVerified = (req) => !originSecret || sameSecret(String(req.headers['x-origin-verify'] || ''), originSecret);
  const canTrustCfIp = (req) => (originSecret ? originVerified(req) : !!env.TRUST_PROXY);
  const ipOf = (req) => (canTrustCfIp(req) && (String(req.headers['cf-connecting-ip'] || '').trim() || (req.headers['x-forwarded-for'] || '').split(',').at(-1).trim())) || req.socket.remoteAddress || '';
  const SEC_COOKIE = `__Host-${COOKIE}`;
  const readCookieVal = (raw, name) => (new RegExp(`(?:^|;\\s*)${name.replace('-', '\\-')}=([\\w-]+)`).exec(raw || '') || [])[1];
  const cookieOf = (req) => (secure ? readCookieVal(req.headers.cookie, SEC_COOKIE) : null) || readCookieVal(req.headers.cookie, COOKIE);
  const bearerOf = (req) => (/^Bearer\s+([\w-]{43})$/.exec(req.headers.authorization || '') || [])[1];
  const userOf = (req) => accounts.session(cookieOf(req));
  const extUserOf = async (req) => (await userOf(req)) || accounts.session(bearerOf(req));
  const setCookie = (res, token) => {
    if (secure) {
      const main = `${SEC_COOKIE}=${token || ''}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${token ? 30 * 86400 : 0}; Secure`;
      // Hapus cookie `sesi` lama saat keluar atau migrasi ke __Host-sesi agar tidak ada sesi ganda.
      const clearOld = `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0; Secure`;
      res.setHeader('set-cookie', [main, clearOld]);
      return;
    }
    res.setHeader('set-cookie', `${COOKIE}=${token || ''}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${token ? 30 * 86400 : 0}`);
  };
  const kickUser = (uid) => pos.kirim([['x', uid]]);

  async function readBody(req) {
    const ct = String(req.headers['content-type'] || '').toLowerCase();
    const parts = []; let size = 0;
    const deadline = setTimeout(() => req.destroy(new Error('timeout')), 8000);
    try {
      for await (const c of req) {
        size += c.length;
        if (size > 8192) throw new AccountError(null, 'Permintaan itu terlalu besar.', 413);
        parts.push(c);
      }
    } catch (err) {
      if (err instanceof AccountError) throw err;
      throw new AccountError(null, 'Permintaan terlalu lama dikirim.', 408);
    } finally {
      clearTimeout(deadline);
    }
    if (size > 0 && !ct.includes('application/json')) {
      throw new AccountError(null, 'Format permintaan harus JSON.', 415);
    }
    let body; try { body = JSON.parse(Buffer.concat(parts).toString() || '{}'); } catch { body = null; }
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new AccountError(null, 'Permintaan itu tidak bisa dibaca.');
    return body;
  }

  const extIds = (env.EXT_IDS || '').split(',').map((s) => s.trim()).filter(Boolean);
  const isExtOrigin = (o) => {
    const m = typeof o === 'string' && /^(chrome-extension|safari-web-extension):\/\/([a-z0-9-]+)$/i.exec(o);
    return !!m && (!extIds.length || extIds.includes(m[2]));
  };
  const corsExt = (req, res) => {
    const o = req.headers.origin;
    if (!isExtOrigin(o)) return false;
    res.setHeader('access-control-allow-origin', o);
    res.setHeader('access-control-allow-credentials', 'true');
    res.setHeader('access-control-allow-headers', 'content-type, x-sebelahan-ext, authorization');
    res.setHeader('access-control-allow-methods', 'GET, POST, OPTIONS');
    res.setHeader('vary', 'origin');
    return true;
  };
  const postExtOk = (req) => {
    try { if (new URL(req.headers.origin).host === req.headers.host) return true; } catch { /* cek origin ekstensi */ }
    return req.headers['x-sebelahan-ext'] === '1' && isExtOrigin(req.headers.origin);
  };

  async function post(req, res, p) {
    const ip = ipOf(req);
    if (p === '/api/ext/session') {
      // Hanya dipanggil same-origin dari skrip konten di sebelahan.com agar Safari (ITP/SameSite) tetap mengenali login pengguna.
      let same = false; try { same = new URL(req.headers.origin).host === req.headers.host; } catch { /* tolak */ }
      if (!same) return json(res, 403, { error: 'origin' });
      const user = await userOf(req);
      if (!user) return json(res, 200, { user: null, token: null });
      if (!await allowDist(`extses:${user.id}`, 20, 5 * 60_000, res)) throw new AccountError(null, 'Terlalu banyak permintaan sesi. Tunggu sebentar.', 429);
      return json(res, 200, { user, token: await accounts.openSession(user.id) });
    }
    if (p === '/api/ext/logout') {
      corsExt(req, res);
      if (!postExtOk(req)) return json(res, 403, { error: 'origin' });
      const b = bearerOf(req);
      if (b) await accounts.closeSession(b);
      return json(res, 200, { ok: true });
    }
    if (p === '/api/ext/ticket' || p === '/api/ext/party') {
      corsExt(req, res);
      if (!postExtOk(req)) return json(res, 403, { error: 'origin' });
      const user = await extUserOf(req);
      if (!user) throw new AccountError(null, `Masuk ke ${MEREK} dulu.`, 401);
      if (p === '/api/ext/ticket') {
        if (!allow(`tiket:${user.id}`, 30, 1) || !await allowDist(`tiket:${user.id}`, 40, 60_000, res)) throw new AccountError(null, 'Terlalu banyak permintaan sambungan. Tunggu sebentar.', 429);
        return json(res, 200, { ticket: await accounts.openExtTicket(user.id), user });
      }
      const body = await readBody(req);
      if (!allow(`party:${user.id}`, 10, 1 / 20) || !await allowDist(`party:${user.id}`, 15, 5 * 60_000, res)) throw new AccountError(null, 'Kamu baru saja memulai banyak party. Tunggu sebentar, lalu coba lagi.', 429);
      const hit = typeof body.url === 'string' ? resolveVideo(body.url) : null;
      if (!hit || !hit.videoId) throw new AccountError('url', 'Putar filmnya dulu, baru buat party.');
      try { const room = await ruang.buat(user, { ...body, url: hit.url }); return json(res, 200, { room: room.id, video: room.video }); } catch (err) { if (err instanceof PartyError) throw new AccountError('url', err.message); throw err; }
    }
    // Permintaan yang mengubah data hanya diterima dari halaman Sebelahan sendiri.
    let same = false; try { same = new URL(req.headers.origin).host === req.headers.host; } catch { /* tanpa Origin: tolak */ }
    if (!same) return json(res, 403, { error: 'origin' });
    if (p === '/api/google' && !google) throw new AccountError(null, 'Masuk dengan Google belum disambungkan. Sementara ini, pakai email.', 503);
    const body = await readBody(req);
    const enter = async (user, extra = {}) => { setCookie(res, await accounts.openSession(user.id)); return json(res, 200, { user, ...extra }); };
    if (['/api/daftar', '/api/masuk', '/api/pulihkan'].includes(p)) {
      const mail = typeof body.email === 'string' ? body.email.trim().toLowerCase().slice(0, 254) : '';
      const okIp = allow(`ip:${ip}`, 20, 0.2) && await allowDist(`auth:ip:${ip}`, 25, 5 * 60_000, res);
      const okMail = allow(`mail:${mail}`, 8, 1 / 30) && await allowDist(`auth:mail:${mail}`, 10, 5 * 60_000, res);
      if (!okIp || !okMail) {
        secLog(log, 'rate_limited', { path: p, ip });
        throw new AccountError(null, 'Terlalu banyak percobaan. Tunggu satu menit, lalu coba lagi.', 429);
      }
      if (p === '/api/masuk') return enter(await accounts.login(body));
      const { user, recovery } = p === '/api/daftar' ? await accounts.register(body) : await accounts.recover(body);
      if (p === '/api/pulihkan') { secLog(log, 'account_recovered', { uid: user.id, ip }); await kickUser(user.id); }
      return enter(user, { recovery });
    }
    if (p === '/api/google') {
      if (!google) throw new AccountError(null, 'Masuk dengan Google belum disambungkan. Sementara ini, pakai email.', 503);
      if (!allow(`ip:${ip}`, 20, 0.2) || !await allowDist(`auth:ip:${ip}`, 25, 5 * 60_000, res)) {
        secLog(log, 'rate_limited', { path: p, ip });
        throw new AccountError(null, 'Terlalu banyak percobaan. Tunggu satu menit, lalu coba lagi.', 429);
      }
      const claims = await google(body.token);
      if (body.password !== undefined && (!allow(`mail:${claims.email.toLowerCase()}`, 8, 1 / 30) || !await allowDist(`auth:mail:${claims.email.toLowerCase()}`, 10, 5 * 60_000, res))) {
        throw new AccountError(null, 'Terlalu banyak percobaan. Tunggu satu menit, lalu coba lagi.', 429);
      }
      const { user, replaced } = await accounts.google(claims, body); if (replaced) await kickUser(user.id);
      return enter(user);
    }
    const token = cookieOf(req), user = await userOf(req);
    if (p === '/api/keluar') { await accounts.closeSession(token); setCookie(res, null); return json(res, 200, { ok: true }); }
    if (!user) throw new AccountError(null, `Masuk ke ${MEREK} dulu.`, 401);
    if (p === '/api/saya') return json(res, 200, { user: await accounts.updateProfile(user.id, body) });
    if (p === '/api/party') {
      if (!allow(`party:${user.id}`, 10, 1 / 20) || !await allowDist(`party:${user.id}`, 15, 5 * 60_000, res)) throw new AccountError(null, 'Kamu baru saja memulai banyak party. Tunggu sebentar, lalu coba lagi.', 429);
      try { const room = await ruang.buat(user, body); return json(res, 200, { room: room.id, video: room.video }); } catch (err) { if (err instanceof PartyError) throw new AccountError('url', err.message); throw err; }
    }
    if (p === '/api/teman') {
      if (!allow(`aksi:${user.id}`, 60, 1)) throw new AccountError(null, 'Terlalu banyak perubahan sekaligus. Tunggu sebentar, lalu coba lagi.', 429);
      const { other, ...hasil } = await friends.act(user.id, body.aksi, body.id); if (hasil.rel === 'blocked') await keluarkan(user.id, other); await kabar.berubah(user.id, other, hasil);
      return json(res, 200, await daftar(user.id));
    }
    if (p === '/api/teman/link') {
      if (body.ganti === true) { if (!allow(`kode:${user.id}`, 5, 1 / 60)) throw new AccountError(null, 'Link-mu baru saja diganti. Tunggu satu menit, lalu coba lagi.', 429); await friends.newCode(user.id); return json(res, 200, await daftar(user.id)); }
      const target = await friends.byCode(body.kode); if (!target) throw new AccountError(null, 'Link pertemanan ini sudah tidak berlaku. Minta yang baru ke temanmu.', 404);
      return json(res, 200, { rel: await minta(user, target.id) });
    }
    if (p === '/api/kabar') { if (typeof body.abaikan === 'string') await kabar.abaikan(user.id, body.abaikan); return json(res, 200, { ok: true }); }
    if (!allow(`uid:${user.id}`, 8, 1 / 30)) throw new AccountError(null, 'Terlalu banyak percobaan. Tunggu satu menit, lalu coba lagi.', 429);
    if (p === '/api/sandi') { const recovery = await accounts.changePassword(user.id, body); await kickUser(user.id); return enter(user, { recovery }); }
    if (p === '/api/hapus-akun') { await accounts.remove(user.id, body, google && body.token ? (await google(body.token)).sub : null); secLog(log, 'account_deleted', { uid: user.id, ip }); await kickUser(user.id); setCookie(res, null); return json(res, 200, { ok: true }); }
    return json(res, 404, { error: 'not found' });
  }

  const daftar = async (uid) => ({ ...await kabar.teman(uid), kode: await friends.code(uid) });
  async function minta(user, target) {
    if (await friends.relation(user.id, target) === 'none' && !allow(`minta:${user.id}`, 20, 20 / 3600)) throw new AccountError(null, 'Kamu sudah mengirim banyak permintaan teman. Coba lagi beberapa menit lagi.', 429);
    const hasil = await friends.ask(user.id, target); await kabar.berubah(user.id, target, { ...hasil, dari: user.name }); return hasil.rel;
  }
  /** Orang yang diblokir langsung keluar dari party yang dipandu pemblokirnya. */
  async function keluarkan(uid, target) {
    for (const { id } of await db.q('SELECT id FROM ruang WHERE pemandu=$1', [uid])) {
      const ada = await ruang.ubah(id, (room, rooms) => { const m = room && [...room.members.values()].find((x) => x.uid === target); if (m) rooms.kick(room, m); return !!m; }); if (ada) await kabar.berdiri(target, id);
    }
  }

  // Tanpa isian Firebase tombolnya disembunyikan, kecuali di komputer sendiri, supaya tampilannya bisa dilihat.
  const lokal = (req) => !env.PUBLIC_URL && /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host || '');
  const partials = async (html, user, req) => {
    const part = (n) => readFile(path.join(ROOT, 'web', 'bagian', n), 'utf8');
    const [head, top, bottom, tombol] = await Promise.all([part('kepala.html'), part(user ? 'atas-masuk.html' : 'atas.html'), part('bawah.html'), part('google.html')]);
    return html.replace('<!--kepala-->', () => head).replace('<!--firebase-->', () => (firebase ? `<meta name="firebase" content="${attr(JSON.stringify(firebase))}">` : '')).replace('<!--google-->', () => (firebase || lokal(req) ? tombol : '')).replace('<!--atas-->', () => top).replace('<!--bawah-->', () => bottom).replaceAll('{{merek}}', MEREK);
  };
  async function servePage(req, res, file, user, code = 200) {
    const html = await partials(await readFile(path.join(ROOT, 'web', file), 'utf8'), user, req);
    res.writeHead(code, { 'content-type': TYPES['.html'], 'cache-control': 'private, no-store' }).end(req.method === 'HEAD' ? undefined : html);
  }
  const allowedOrigins = (env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);

  const GZIP = new Set(['.js', '.css', '.svg', '.json', '.sh']), packed = new Map(), gzipAsync = promisify(gzip);
  async function serveFile(req, res, file, headers = {}) {
    let info;
    try { info = await stat(file); } catch { info = null; }
    if (!info || !info.isFile()) return false;
    const tag = `"${(env.VERCEL_DEPLOYMENT_ID || '').slice(-8)}${info.size.toString(36)}-${Math.floor(info.mtimeMs).toString(36)}"`;
    const cache = env.VERCEL && GZIP.has(path.extname(file)) ? 'private, no-cache, must-revalidate' : 'no-cache';
    const head = { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', etag: tag, 'cache-control': cache, 'accept-ranges': 'bytes', ...(env.VERCEL ? { 'vercel-cdn-cache-control': 'public, max-age=31536000' } : {}), ...headers };
    if (req.headers['if-none-match'] === tag) { res.writeHead(304, head).end(); return true; }
    if (GZIP.has(path.extname(file)) && info.size > 1024 && !req.headers.range && /\bgzip\b/.test(req.headers['accept-encoding'] || '')) {
      let hit = packed.get(file);
      if (hit?.tag !== tag) { hit = { tag, body: await gzipAsync(await readFile(file)) }; packed.set(file, hit); }
      res.writeHead(200, { ...head, 'content-encoding': 'gzip', vary: 'accept-encoding', 'content-length': hit.body.length }).end(req.method === 'HEAD' ? undefined : hit.body); return true;
    }
    const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || '');
    let start = 0, end = info.size - 1, code = 200;
    if (range) {
      start = Number(range[1]); end = range[2] ? Math.min(Number(range[2]), end) : end;
      if (start > end) { res.writeHead(416, { 'content-range': `bytes */${info.size}` }).end(); return true; }
      code = 206; head['content-range'] = `bytes ${start}-${end}/${info.size}`;
    }
    head['content-length'] = info.size ? end - start + 1 : 0;
    res.writeHead(code, head);
    if (req.method === 'HEAD' || !info.size) res.end();
    else createReadStream(file, { start, end }).on('error', () => res.destroy()).pipe(res);
    return true;
  }

  const json = (res, code, body) => res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }).end(JSON.stringify(body));

  const server = http.createServer(async (req, res) => {
    try {
      res.setHeader('x-content-type-options', 'nosniff');
      res.setHeader('referrer-policy', 'strict-origin-when-cross-origin');
      res.setHeader('permissions-policy', 'camera=(self), microphone=(self), geolocation=()');
      res.setHeader('x-frame-options', 'DENY');
      res.setHeader('cross-origin-opener-policy', 'same-origin-allow-popups');
      res.setHeader('cross-origin-resource-policy', 'same-site');
      res.setHeader('x-permitted-cross-domain-policies', 'none');
      const baseCsp = (terjemah(req) ? CSP_TERJEMAH : CSP) + (secure ? '; upgrade-insecure-requests' : '');
      res.setHeader('content-security-policy', baseCsp);
      if (secure) res.setHeader('strict-transport-security', 'max-age=31536000; includeSubDomains; preload');
      if (!originVerified(req)) {
        secLog(log, 'origin_mismatch', { host: req.headers.host, path: req.url?.slice(0, 80) });
        return json(res, 403, { error: 'origin' });
      }
      let p;
      try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { return json(res, 400, { error: 'url' }); }
      const ip = ipOf(req);
      // Pembatas laju dasar per IP di memori berbatas agar banjir HTTP tidak membebani server/database.
      if (!env.MODE_UJI && p.startsWith('/api/') && !allow(`api:${ip}`, 120, 4)) {
        res.setHeader('retry-after', '5');
        secLog(log, 'rate_limited', { path: p, ip });
        return json(res, 429, { error: 'slow' });
      }
      if (firebase && PAKAI_GOOGLE.includes(p)) res.setHeader('content-security-policy', longgarkan(terjemah(req) ? CSP_TERJEMAH : CSP, izinGoogle(firebase)) + (secure ? '; upgrade-insecure-requests' : ''));
      if (req.method === 'OPTIONS' && (p.startsWith('/api/ext/') || p === '/api/config') && corsExt(req, res)) return res.writeHead(204).end();
      if (req.method === 'POST' && p.startsWith('/api/')) return await post(req, res, p);
      if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, 405, { error: 'method' });
      if (p === '/api/ext/me') {
        corsExt(req, res);
        res.setHeader('cross-origin-resource-policy', 'cross-origin');
        return json(res, 200, { user: await extUserOf(req) });
      }
      if (p === '/api/ext/version') {
        corsExt(req, res);
        res.setHeader('cross-origin-resource-policy', 'cross-origin');
        return json(res, 200, { version: EXT_VERSION, safariZip: '/download/sebelahan-safari.zip', chromeZip: '/download/sebelahan-extension.zip', installSh: '/install-safari.sh' });
      }
      if (p === '/ext-sidebar' || p === '/ext-popup') {
        res.removeHeader('x-frame-options');
        res.setHeader('cross-origin-resource-policy', 'cross-origin');
        const ancestors = p === '/ext-sidebar'
          ? [...EXT_PROVIDERS, ...(!env.VERCEL ? ['http://localhost:*', 'http://127.0.0.1:*'] : [])].join(' ')
          : 'chrome-extension://* safari-web-extension://*';
        res.setHeader('content-security-policy', CSP.replace("frame-ancestors 'none'", `frame-ancestors ${ancestors}`) + (secure ? '; upgrade-insecure-requests' : ''));
        if (p === '/ext-sidebar') res.setHeader('permissions-policy', 'camera=*, microphone=*, autoplay=*, clipboard-write=*');
        const html = (await readFile(path.join(ROOT, 'web', p === '/ext-sidebar' ? 'ext-sidebar.html' : 'ext-popup.html'), 'utf8')).replaceAll('{{merek}}', MEREK);
        return res.writeHead(200, { 'content-type': TYPES['.html'], 'cache-control': 'private, no-store' }).end(req.method === 'HEAD' ? undefined : html);
      }
      if (p === '/api/saya') {
        const user = await userOf(req);
        if (user) setCookie(res, cookieOf(req));
        return json(res, 200, { user });
      }
      if (p === '/api/kabar' || p === '/api/teman') {
        const user = await userOf(req);
        if (!user) return json(res, 401, { error: `Masuk ke ${MEREK} dulu.` });
        return json(res, 200, p === '/api/teman' ? await daftar(user.id) : { undangan: await kabar.undangan(user.id), permintaan: await friends.incoming(user.id) });
      }
      if (p === '/api/youtube') {
        const user = await userOf(req), kata = (new URL(req.url, 'http://x').searchParams.get('q') || '').trim().slice(0, 100); if (!user) return json(res, 401, { error: `Masuk ke ${MEREK} dulu.` });
        if (!allow(`video:${user.id}`, 20, 0.5)) return json(res, 429, { error: 'slow' });
        return json(res, 200, { video: kata ? await youtube.cari(kata) : await youtube.beranda() });
      }
      if (p.startsWith('/api/teman/link/')) {
        if (!allow(`link:${ip}`, 30, 0.5)) return json(res, 429, { error: 'slow' });
        const pemilik = await friends.byCode(p.slice(16)), user = await userOf(req); if (!pemilik) return json(res, 404, { error: 'gone' });
        return json(res, 200, { name: pemilik.name, seat: pemilik.seat, rel: !user ? null : user.id === pemilik.id ? 'saya' : await friends.relation(user.id, pemilik.id) });
      }
      if (p === '/api/health') return json(res, 200, { ok: true });
      if (p === '/api/config') {
        corsExt(req, res);
        res.setHeader('cross-origin-resource-policy', 'cross-origin');
        const user = await extUserOf(req);
        // Kredensial Cloudflare TURN hanya diberikan ke pengguna yang sudah masuk agar kuota 1.000 GB tidak bisa dicuri anonim.
        if (!user) return json(res, 200, { iceServers: stunServers(env) });
        if (!allow(`cfg:${user.id}`, 20, 0.2) || !await allowDist(`cfg:${user.id}`, 30, 5 * 60_000, res)) return json(res, 429, { error: 'slow' });
        return json(res, 200, { iceServers: await resolveIceServers(env, now()) });
      }
      const room = /^\/api\/ruang\/([a-z0-9]{10})$/.exec(p);
      if (room) {
        if (!allow(`ruang:${ip}`, 40, 1)) return json(res, 429, { error: 'slow' });
        const info = await ruang.info(room[1]);
        return info ? json(res, 200, info) : json(res, 404, { error: 'gone' });
      }
      if (p === '/install') return res.writeHead(302, { location: '/start' }).end(); // link lama
      const page = PAGES.find(([re]) => re.test(p));
      if (page) {
        const user = await userOf(req);
        if (user) setCookie(res, cookieOf(req));
        if (page[2] && !user) return res.writeHead(302, { location: `/sign-in?next=${encodeURIComponent(req.url)}`, 'cache-control': 'no-store' }).end();
        return await servePage(req, res, page[1], user);
      }
      const base = p.startsWith('/shared/') ? ROOT : p.startsWith('/uji/') && env.MODE_UJI ? path.join(ROOT, 'tests') : path.join(ROOT, 'web');
      const rel = p.startsWith('/uji/') ? p.slice(4) : p;
      const file = path.join(base, rel);
      const jail = p.startsWith('/shared/') ? path.join(ROOT, 'shared') : base;
      const fileHead = p.startsWith('/shared/') || p.startsWith('/assets/') || p.startsWith('/css/') || p.startsWith('/js/')
        ? { 'cross-origin-resource-policy': 'cross-origin' } : {};
      if (!p.includes('\0') && !p.endsWith('.html') && file.startsWith(jail + path.sep) && await serveFile(req, res, file, fileHead)) return;
      res.statusCode = 404;
      await serve404(req, res);
    } catch (err) {
      if (err instanceof AccountError && !res.headersSent) {
        if (err.status === 503) { res.setHeader('retry-after', '3'); secLog(log, 'scrypt_overload', { path: req.url?.slice(0, 60) }); }
        return json(res, err.status, { error: err.message, field: err.field });
      }
      log.error('[http]', err);
      if (!res.headersSent) json(res, 500, { error: 'server' }); else res.destroy();
    }
  });
  // Proteksi Slowloris: batas waktu header & body permintaan HTTP.
  server.headersTimeout = 10_000;
  server.requestTimeout = 20_000;
  server.keepAliveTimeout = 15_000;
  async function serve404(req, res) {
    if (!(req.headers.accept || '').includes('text/html')) return json(res, 404, { error: 'not found' });
    return servePage(req, res, '404.html', await userOf(req), 404);
  }

  function originOk(req, ticket = null) {
    const o = req.headers.origin;
    if (!o) return !requireOrigin;
    if (allowedOrigins.includes(o)) return true;
    if (ticket && /^[\w-]{43}$/.test(ticket) && isExtOrigin(o)) return true;
    try { return new URL(o).host === req.headers.host; } catch { return false; }
  }

  const wsPerIp = new Map();
  const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });
  server.on('upgrade', (req, socket, head) => {
    socket.on('error', () => socket.destroy());
    if (!originVerified(req)) {
      secLog(log, 'origin_mismatch', { ws: true, host: req.headers.host });
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      return;
    }
    const u = new URL(req.url, 'http://x');
    if (u.pathname !== '/ws' || !originOk(req, u.searchParams.get('ticket'))) {
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      return;
    }
    const ip = ipOf(req);
    const cur = wsPerIp.get(ip) || 0;
    if (cur >= maxWsPerIp || !allow(`wsup:${ip}`, env.MODE_UJI ? 120 : 25, env.MODE_UJI ? 4 : 0.5)) {
      secLog(log, 'ws_flood_blocked', { ip, cur });
      socket.end('HTTP/1.1 429 Too Many Requests\r\nRetry-After: 5\r\nConnection: close\r\n\r\n');
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      ws._ip = ip;
      wsPerIp.set(ip, (wsPerIp.get(ip) || 0) + 1);
      wss.emit('connection', ws, req);
    });
  });

  // Vercel boleh membekukan mesin begitu soket terakhirnya tutup, jadi pekerjaan penutupnya dititipkan.
  const titip = (janji) => { if (env.VERCEL) import('@vercel/functions').then((v) => v.waitUntil(janji)).catch(() => {}); };
  /** Duduk hanya selama sesinya masih sama: tab lain yang mengambil kursi membuat sesi baru. */
  const cari = (room, seat) => { const m = room?.members.get(seat.member); return m && m.online && m.session === seat.session ? m : null; };

  wss.on('connection', (ws, req) => {
    let seat = null, conn = null, uid = null, baris = Promise.resolve();
    const cookie = cookieOf(req), tiket = new URL(req.url, 'http://x').searchParams.get('ticket');
    let akunTiket;
    const siapa = async () => {
      if (tiket) {
        if (akunTiket === undefined) akunTiket = await accounts.useExtTicket(tiket);
        return akunTiket;
      }
      return accounts.session(cookie);
    };
    ws.alive = true;
    const general = new Bucket(60, 20), signal = new Bucket(400, 60), chat = new Bucket(6, 1), entry = new Bucket(5, 0.2);
    const send = (msg) => { if (ws.readyState === 1) ws.send(JSON.stringify(msg)); };
    const giliran = (fn) => { baris = baris.then(fn).catch((err) => { if (!hilang(err)) log.error('[ws]', err); }); return baris; };
    // Putus soket anonim yang menggantung terlalu lama agar serangan WebSocket flood tidak menguras RAM.
    const authTimer = setTimeout(() => {
      if (!conn && ws.readyState === 1) {
        secLog(log, 'ws_unauth_timeout', { ip: ws._ip });
        ws.close(4008, 'auth-timeout');
      }
    }, wsAuthTimeoutMs);
    // Permintaan pindah; panel menyambung lewat soket baru sebelum soket ini diputus.
    const usia = pindah && setTimeout(() => { if (seat) send({ t: 'pindah' }); else ws.close(1012, 'pindah'); }, pindah * (0.9 + Math.random() * 0.1));
    const hadir = async (user) => {
      if (conn) return;
      clearTimeout(authTimer);
      ws.uid = uid = user.id;
      conn = await pos.pasang({ uid, send, tutup: (kode) => ws.close(kode, 'server') });
    };
    ws.on('pong', () => { ws.alive = true; });
    ws.on('error', () => {});
    ws.on('message', (data, binary) => {
      let msg;
      try { msg = binary ? null : JSON.parse(data.toString()); } catch { msg = null; }
      if (!msg || typeof msg !== 'object' || typeof msg.t !== 'string') return ws.close(1003, 'format');
      if (!(msg.t === 'signal' ? signal : general).take()) return;
      if (msg.t === 'ping') return send({ t: 'pong', c: msg.c, serverTime: now() });
      if ((msg.t === 'chat' || msg.t === 'react') && seat && !chat.take(msg.t === 'react' ? 0.5 : 1)) {
        return msg.t === 'chat' ? send({ t: 'error', code: 'slow', message: 'Pesanmu terlalu cepat. Tunggu sebentar.' }) : undefined;
      }
      giliran(() => olah(msg));
    });
    async function olah(msg) {
      try {
        if (msg.t === 'hadir') { const user = !conn && await siapa(); if (user) { await pos.siap(); await hadir(user); await kabar.segarkan(uid); } return; }
        if (msg.t === 'create' || msg.t === 'join') {
          if (seat) return;
          if (!entry.take()) throw new PartyError('slow', 'Terlalu sering mencoba. Tunggu beberapa detik.');
          const user = await siapa();
          if (!user) throw new PartyError('auth', `Masuk ke ${MEREK} dulu.`);
          const id = msg.t === 'create' ? (await ruang.buat(user, msg)).id : typeof msg.room === 'string' ? msg.room : '';
          const pemandu = msg.t === 'join' && await ruang.baca(id, (room, rooms) => room && rooms.hostUid(room));
          if (pemandu && await friends.isBlocked(pemandu, user.id)) throw new PartyError('tolak', 'Party ini tidak terbuka untukmu.');
          await pos.siap(); await hadir(user);
          // Kirim kredensial TURN terautentikasi SEBELUM joined/member agar setiap RTCPeerConnection (termasuk Safari ITP tanpa cookie /api/config) langsung memakai TURN sejak awal.
          const ice = await resolveIceServers(env, now());
          if (!msg.lanjut) send({ t: 'config', iceServers: ice });
          seat = await ruang.ubah(id, (_, rooms, kirim) => { const { member } = rooms.join(user, { ...msg, room: id }, kirim(conn)); return { room: id, member: member.id, session: member.session, uid, name: member.name, seat: member.seat }; });
          if (msg.lanjut) send({ t: 'config', iceServers: ice });
          await kabar.duduk(uid, conn, id); await kabar.kenalkan(id, seat.member, uid, conn);
          return;
        }
        if (!seat) return;
        // Sinyal WebRTC (SDP & ICE) tidak mengubah isi ruang: kirim langsung tanpa kunci FOR UPDATE di database agar koneksi cepat & tidak antre.
        if (msg.t === 'signal') {
          if (typeof msg.to !== 'string' || !msg.data || typeof msg.data !== 'object') return;
          const targetConn = await ruang.baca(seat.room, (room) => {
            const me = cari(room, seat);
            const to = me && room.members.get(msg.to);
            return to && to.online && to.id !== me.id ? to.send?.conn : null;
          });
          if (!targetConn) return;
          const paket = { t: 'signal', from: seat.member, data: msg.data };
          const lokal = pos.soket.get(targetConn);
          if (lokal) lokal.send(paket);
          else await pos.kirim([['c', [targetConn], paket]]);
          return;
        }
        // Tempat yang sudah diambil alih tab lain tidak lagi berhak mengirim.
        if (['daftar-teman', 'undang', 'teman'].includes(msg.t)) {
          const orang = await ruang.baca(seat.room, (room) => cari(room, seat) && new Map([...room.members].map(([k, m]) => [k, m.uid]))); if (!orang) return;
          if (msg.t === 'daftar-teman') return send({ t: 'teman', list: (await kabar.teman(uid, seat.room)).teman });
          if (msg.t === 'undang') { await kabar.undang(seat, msg.id); return send({ t: 'diundang', id: msg.id }); }
          const lain = orang.get(msg.to); if (!lain || lain === uid) return;
          if (msg.aksi === 'minta') await minta({ id: uid, name: seat.name }, lain);
          if (msg.aksi === 'blokir') { const { other, ...hasil } = await friends.block(uid, lain); await kabar.berubah(uid, other, hasil); await keluarkan(uid, other); }
          return;
        }
        await ruang.ubah(seat.room, (room, rooms) => { const m = cari(room, seat); if (m) rooms.handle(room, m, msg); });
        if (msg.t === 'leave') { seat = null; await kabar.duduk(uid, conn, null); ws.close(1000, 'leave'); }
      } catch (err) {
        if (err instanceof PartyError) send({ t: 'error', code: err.code, message: err.message, fatal: !seat, ...(err.code === 'undang' ? { id: msg.id } : {}) });
        else if (err instanceof AccountError) send({ t: 'error', code: 'teman', message: err.message });
        else { log.error('[ws]', err); send({ t: 'error', code: 'server', message: 'Ada masalah di server kami.' }); }
      }
    }
    ws.on('close', () => {
      clearTimeout(authTimer);
      clearTimeout(usia);
      if (ws._ip) {
        const left = (wsPerIp.get(ws._ip) || 1) - 1;
        if (left <= 0) wsPerIp.delete(ws._ip); else wsPerIp.set(ws._ip, left);
      }
      titip(giliran(async () => { if (!conn) return; pos.soket.delete(conn); await lepas({ conn, uid, ruang: seat?.room }); }));
    });
  });
  /** Sambungan yang sudah tutup, entah baik-baik atau karena mesinnya mati. Kursi yang sudah pindah soket tidak ikut kosong. */
  async function lepas({ conn, uid, ruang: id }) {
    if (id) await ruang.ubah(id, (room, rooms) => { const m = room && [...room.members.values()].find((x) => x.online && x.send.conn === conn); if (m) rooms.offline(room, m); });
    await kabar.pergi(uid, conn);
  }

  const beat = setInterval(() => {
    for (const ws of wss.clients) { if (!ws.alive) ws.terminate(); else { ws.alive = false; ws.ping(); } }
  }, 25_000);
  let detak = 0, sibuk = false;
  const jaga = setInterval(async () => {
    if (sibuk || !wss.clients.size) return;
    sibuk = true;
    try {
      const saat = now(); for (const { id } of await db.q('SELECT id FROM ruang WHERE bangun<=$1 LIMIT 100', [saat])) await ruang.ubah(id, () => {});
      await kabar.turunkan();
      if (detak % 10 === 0) { await pos.siap(); for (const s of await pos.denyut()) await lepas(s); }
      if (detak % 300 === 0) { await accounts.sweep(); await distLimiter.sweep(); memLimiter.sweep(); }
    } catch (err) { log.error('[jaga]', err); } finally { detak++; sibuk = false; }
  }, Math.min(1000, jedaStatus || 1000));
  const stop = async () => {
    clearInterval(beat); clearInterval(jaga); const tutup = [...wss.clients].map((ws) => new Promise((r) => { ws.on('close', r); ws.terminate(); }));
    await Promise.all(tutup); await new Promise((r) => { server.close(r); server.closeAllConnections(); });
    await new Promise((r) => setTimeout(r, 50)); await pos.tutup(); await db.tutup();
  };
  return { server, wss, db, pos, ruang, lepas, accounts, friends, kabar, youtube, stop };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT) || 8787;
  const app = createApp({ env: { DATA_DIR: path.join(ROOT, 'data', 'pg'), ...process.env } });
  app.server.listen(port, () => console.log(`${MEREK} berjalan di http://localhost:${port}`));
  app.youtube.beranda(); // siapkan daftar videonya sebelum ada yang membuka
  for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => app.stop().then(() => process.exit(0)));
}
