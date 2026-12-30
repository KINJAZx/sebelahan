import { MEREK } from '../shared/merek.js';
import { gzip } from 'node:zlib';
import { promisify } from 'node:util';
import http from 'node:http';
import { createHmac } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { WebSocketServer } from 'ws';
import { Rooms, PartyError } from './rooms.js';
import { Accounts, AccountError } from './accounts.js';
import { Friends } from './friends.js';
import { Kabar } from './kabar.js';
import { YouTube } from './youtube.js';
import { firebaseConfig, pemeriksaGoogle } from './google.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml',
  '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.mp4': 'video/mp4', '.webmanifest': 'application/manifest+json',
};
// [alamat, berkas, wajib masuk]
const PAGES = [
  [/^\/$/, 'index.html'], [/^\/sign-in$/, 'masuk.html'], [/^\/sign-up$/, 'daftar.html'], [/^\/reset-password$/, 'lupa-sandi.html'], [/^\/account$/, 'akun.html', true],
  [/^\/start$/, 'mulai.html', true], [/^\/help$/, 'bantuan.html'], [/^\/privacy$/, 'privasi.html'],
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
// Jendela pilih akun Google hanya dibuka dari halaman-halaman ini.
const PAKAI_GOOGLE = ['/sign-in', '/sign-up', '/account'], izinGoogle = (fb) => ({ 'script-src': 'https://apis.google.com', 'frame-src': `https://${fb.authDomain}`, 'connect-src': 'https://identitytoolkit.googleapis.com https://securetoken.googleapis.com' });
const attr = (s) => s.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');
const terjemah = (req) => /(?:^|;\s*)googtrans=(?:\/|%2F)id(?:\/|%2F)[\w-]{2,12}(?:;|$)/i.test(req.headers.cookie || '');

export function iceServers(env = process.env, now = Date.now()) {
  const list = [{ urls: (env.STUN_URL || 'stun:stun.l.google.com:19302').split(',') }];
  if (env.TURN_URL && env.TURN_SECRET) {
    const username = `${Math.floor(now / 1000) + 6 * 3600}:nonton`;
    list.push({ urls: env.TURN_URL.split(','), username, credential: createHmac('sha1', env.TURN_SECRET).update(username).digest('base64') });
  }
  return list;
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

export function createApp({ env = process.env, rooms = new Rooms(), accounts = new Accounts(env.DB_FILE || ':memory:'), log = console, google, jedaStatus, ambil } = {}) {
  const friends = new Friends(accounts.db), kabar = new Kabar({ friends, rooms, jeda: jedaStatus });
  const firebase = firebaseConfig(env); google ||= firebase && pemeriksaGoogle(firebase.projectId);
  const youtube = new YouTube({ key: env.YOUTUBE_API_KEY, ambil });
  const secure = (env.PUBLIC_URL || '').startsWith('https:');
  const buckets = new Map();
  const allow = (key, size, perSec) => {
    if (!buckets.has(key)) buckets.set(key, new Bucket(size, perSec));
    return buckets.get(key).take();
  };
  const ipOf = (req) => (env.TRUST_PROXY && (req.headers['x-forwarded-for'] || '').split(',').at(-1).trim()) || req.socket.remoteAddress || '';
  const cookieOf = (req) => (new RegExp(`(?:^|;\\s*)${COOKIE}=([\\w-]+)`).exec(req.headers.cookie || '') || [])[1];
  const userOf = (req) => accounts.session(cookieOf(req));
  const setCookie = (res, token) => res.setHeader('set-cookie', `${COOKIE}=${token || ''}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${token ? 30 * 86400 : 0}${secure ? '; Secure' : ''}`);
  const kickUser = (uid) => { for (const ws of wss.clients) if (ws.uid === uid) ws.close(4001, 'akun'); };

  async function readBody(req) {
    const parts = []; let size = 0;
    for await (const c of req) { size += c.length; if (size > 8192) throw new AccountError(null, 'Permintaan itu terlalu besar.', 413); parts.push(c); }
    let body; try { body = JSON.parse(Buffer.concat(parts).toString() || '{}'); } catch { body = null; }
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new AccountError(null, 'Permintaan itu tidak bisa dibaca.');
    return body;
  }

  async function post(req, res, p) {
    // Permintaan yang mengubah data hanya diterima dari halaman Sebelahan sendiri.
    let same = false; try { same = new URL(req.headers.origin).host === req.headers.host; } catch { /* tanpa Origin: tolak */ }
    if (!same) return json(res, 403, { error: 'origin' });
    const body = await readBody(req);
    const enter = (user, extra = {}) => { setCookie(res, accounts.openSession(user.id)); return json(res, 200, { user, ...extra }); };
    if (['/api/daftar', '/api/masuk', '/api/pulihkan'].includes(p)) {
      const mail = typeof body.email === 'string' ? body.email.trim().toLowerCase().slice(0, 254) : '';
      if (!allow(`ip:${ipOf(req)}`, 20, 0.2) || !allow(`mail:${mail}`, 8, 1 / 30)) throw new AccountError(null, 'Terlalu banyak percobaan. Tunggu satu menit, lalu coba lagi.', 429);
      if (p === '/api/masuk') return enter(await accounts.login(body));
      const { user, recovery } = p === '/api/daftar' ? await accounts.register(body) : await accounts.recover(body);
      if (p === '/api/pulihkan') kickUser(user.id);
      return enter(user, { recovery });
    }
    if (p === '/api/google') {
      if (!google) throw new AccountError(null, 'Masuk dengan Google belum disambungkan. Sementara ini, pakai email.', 503);
      if (!allow(`ip:${ipOf(req)}`, 20, 0.2)) throw new AccountError(null, 'Terlalu banyak percobaan. Tunggu satu menit, lalu coba lagi.', 429);
      const claims = await google(body.token);
      if (body.password !== undefined && !allow(`mail:${claims.email.toLowerCase()}`, 8, 1 / 30)) throw new AccountError(null, 'Terlalu banyak percobaan. Tunggu satu menit, lalu coba lagi.', 429);
      const { user, replaced } = await accounts.google(claims, body); if (replaced) kickUser(user.id);
      return enter(user);
    }
    const token = cookieOf(req), user = userOf(req);
    if (p === '/api/keluar') { accounts.closeSession(token); setCookie(res, null); return json(res, 200, { ok: true }); }
    if (!user) throw new AccountError(null, `Masuk ke ${MEREK} dulu.`, 401);
    if (p === '/api/saya') return json(res, 200, { user: accounts.updateProfile(user.id, body) });
    if (p === '/api/party') {
      if (!allow(`party:${user.id}`, 10, 1 / 20)) throw new AccountError(null, 'Kamu baru saja memulai banyak party. Tunggu sebentar, lalu coba lagi.', 429);
      try { const room = rooms.open(user, body); return json(res, 200, { room: room.id, video: room.video }); } catch (err) { if (err instanceof PartyError) throw new AccountError('url', err.message); throw err; }
    }
    if (p === '/api/teman') {
      if (!allow(`aksi:${user.id}`, 60, 1)) throw new AccountError(null, 'Terlalu banyak perubahan sekaligus. Tunggu sebentar, lalu coba lagi.', 429);
      const { other, ...hasil } = friends.act(user.id, body.aksi, body.id); keluarkan(user.id, hasil.rel === 'blocked' && other); kabar.berubah(user.id, other, hasil);
      return json(res, 200, daftar(user.id));
    }
    if (p === '/api/teman/link') {
      if (body.ganti === true) { if (!allow(`kode:${user.id}`, 5, 1 / 60)) throw new AccountError(null, 'Link-mu baru saja diganti. Tunggu satu menit, lalu coba lagi.', 429); friends.newCode(user.id); return json(res, 200, daftar(user.id)); }
      const target = friends.byCode(body.kode); if (!target) throw new AccountError(null, 'Link pertemanan ini sudah tidak berlaku. Minta yang baru ke temanmu.', 404);
      return json(res, 200, { rel: minta(user, target.id) });
    }
    if (p === '/api/kabar') { if (typeof body.abaikan === 'string') kabar.abaikan(user.id, body.abaikan); return json(res, 200, { ok: true }); }
    if (!allow(`uid:${user.id}`, 8, 1 / 30)) throw new AccountError(null, 'Terlalu banyak percobaan. Tunggu satu menit, lalu coba lagi.', 429);
    if (p === '/api/sandi') { const recovery = await accounts.changePassword(user.id, body); kickUser(user.id); return enter(user, { recovery }); }
    if (p === '/api/hapus-akun') { await accounts.remove(user.id, body, google && body.token ? (await google(body.token)).sub : null); kickUser(user.id); setCookie(res, null); return json(res, 200, { ok: true }); }
    return json(res, 404, { error: 'not found' });
  }

  const daftar = (uid) => ({ ...kabar.teman(uid), kode: friends.code(uid) });
  function minta(user, target) {
    if (friends.relation(user.id, target) === 'none' && !allow(`minta:${user.id}`, 20, 20 / 3600)) throw new AccountError(null, 'Kamu sudah mengirim banyak permintaan teman. Coba lagi beberapa menit lagi.', 429);
    const hasil = friends.ask(user.id, target); kabar.berubah(user.id, target, { ...hasil, dari: user.name }); return hasil.rel;
  }
  /** Orang yang diblokir langsung keluar dari party yang dipandu pemblokirnya. */
  function keluarkan(uid, target) {
    if (target) for (const room of rooms.rooms.values()) if (rooms.hostUid(room) === uid) for (const m of [...room.members.values()]) if (m.uid === target) rooms.kick(room, m);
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

  const GZIP = new Set(['.js', '.css', '.svg', '.json']), packed = new Map(), gzipAsync = promisify(gzip);
  async function serveFile(req, res, file, headers = {}) {
    let info;
    try { info = await stat(file); } catch { info = null; }
    if (!info || !info.isFile()) return false;
    const tag = `"${info.size.toString(36)}-${Math.floor(info.mtimeMs).toString(36)}"`;
    const head = { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', etag: tag, 'cache-control': 'no-cache', 'accept-ranges': 'bytes', ...headers };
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
      res.setHeader('content-security-policy', terjemah(req) ? CSP_TERJEMAH : CSP);
      if ((env.PUBLIC_URL || '').startsWith('https:')) res.setHeader('strict-transport-security', 'max-age=31536000');
      let p;
      try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { return json(res, 400, { error: 'url' }); }
      if (firebase && PAKAI_GOOGLE.includes(p)) res.setHeader('content-security-policy', longgarkan(terjemah(req) ? CSP_TERJEMAH : CSP, izinGoogle(firebase)));
      if (req.method === 'POST' && p.startsWith('/api/')) return await post(req, res, p);
      if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, 405, { error: 'method' });
      if (p === '/api/saya') return json(res, 200, { user: userOf(req) });
      if (p === '/api/kabar' || p === '/api/teman') {
        const user = userOf(req);
        if (!user) return json(res, 401, { error: `Masuk ke ${MEREK} dulu.` });
        return json(res, 200, p === '/api/teman' ? daftar(user.id) : { undangan: kabar.undangan(user.id), permintaan: friends.incoming(user.id) });
      }
      if (p === '/api/youtube') {
        const user = userOf(req), kata = (new URL(req.url, 'http://x').searchParams.get('q') || '').trim().slice(0, 100); if (!user) return json(res, 401, { error: `Masuk ke ${MEREK} dulu.` });
        if (!allow(`video:${user.id}`, 20, 0.5)) return json(res, 429, { error: 'slow' });
        return json(res, 200, { video: kata ? await youtube.cari(kata) : await youtube.beranda() });
      }
      if (p.startsWith('/api/teman/link/')) {
        if (!allow(`link:${ipOf(req)}`, 30, 0.5)) return json(res, 429, { error: 'slow' });
        const pemilik = friends.byCode(p.slice(16)), user = userOf(req); if (!pemilik) return json(res, 404, { error: 'gone' });
        return json(res, 200, { name: pemilik.name, seat: pemilik.seat, rel: !user ? null : user.id === pemilik.id ? 'saya' : friends.relation(user.id, pemilik.id) });
      }
      if (p === '/api/health') return json(res, 200, { ok: true });
      if (p === '/api/config') return json(res, 200, { iceServers: iceServers(env) });
      const room = /^\/api\/ruang\/([a-z0-9]{10})$/.exec(p);
      if (room) {
        const info = rooms.info(room[1]);
        return info ? json(res, 200, info) : json(res, 404, { error: 'gone' });
      }
      if (p === '/install') return res.writeHead(302, { location: '/start' }).end(); // link lama
      const page = PAGES.find(([re]) => re.test(p));
      if (page) {
        const user = userOf(req);
        if (page[2] && !user) return res.writeHead(302, { location: `/sign-in?next=${encodeURIComponent(req.url)}`, 'cache-control': 'no-store' }).end();
        return await servePage(req, res, page[1], user);
      }
      const base = p.startsWith('/shared/') ? ROOT : p.startsWith('/uji/') && env.MODE_UJI ? path.join(ROOT, 'tests') : path.join(ROOT, 'web');
      const rel = p.startsWith('/uji/') ? p.slice(4) : p;
      const file = path.join(base, rel);
      const jail = p.startsWith('/shared/') ? path.join(ROOT, 'shared') : base;
      if (!p.includes('\0') && !p.endsWith('.html') && file.startsWith(jail + path.sep) && await serveFile(req, res, file)) return;
      res.statusCode = 404;
      await serve404(req, res);
    } catch (err) {
      if (err instanceof AccountError && !res.headersSent) return json(res, err.status, { error: err.message, field: err.field });
      log.error('[http]', err);
      if (!res.headersSent) json(res, 500, { error: 'server' }); else res.destroy();
    }
  });
  async function serve404(req, res) {
    if (!(req.headers.accept || '').includes('text/html')) return json(res, 404, { error: 'not found' });
    return servePage(req, res, '404.html', userOf(req), 404);
  }

  function originOk(req) {
    const o = req.headers.origin;
    if (!o) return true;
    if (allowedOrigins.includes(o)) return true;
    try { return new URL(o).host === req.headers.host; } catch { return false; }
  }

  const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });
  server.on('upgrade', (req, socket, head) => {
    socket.on('error', () => socket.destroy());
    if (new URL(req.url, 'http://x').pathname !== '/ws' || !originOk(req)) {
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
  });

  wss.on('connection', (ws, req) => {
    let seat = null, conn = null;
    const cookie = cookieOf(req);
    ws.alive = true;
    const general = new Bucket(60, 20), signal = new Bucket(400, 60), chat = new Bucket(6, 1), entry = new Bucket(5, 0.2);
    const send = (msg) => { if (ws.readyState === 1) ws.send(JSON.stringify(msg)); };
    const duduk = () => (seat && seat.member.send === send && seat.member.online ? seat : null);
    const hadir = (user) => { ws.uid = user.id; if (conn) kabar.segarkan(user.id); else kabar.datang(conn = { uid: user.id, send, seat: duduk }); };
    ws.on('pong', () => { ws.alive = true; });
    ws.on('error', () => {});
    ws.on('message', (data, binary) => {
      let msg;
      try { msg = binary ? null : JSON.parse(data.toString()); } catch { msg = null; }
      if (!msg || typeof msg !== 'object' || typeof msg.t !== 'string') return ws.close(1003, 'format');
      if (!(msg.t === 'signal' ? signal : general).take()) return;
      if (msg.t === 'ping') return send({ t: 'pong', c: msg.c, serverTime: rooms.now() });
      try {
        if (msg.t === 'hadir') { const user = !conn && accounts.session(cookie); if (user) hadir(user); return; }
        if (msg.t === 'create' || msg.t === 'join') {
          if (seat) return;
          if (!entry.take()) throw new PartyError('slow', 'Terlalu sering mencoba. Tunggu beberapa detik.');
          const user = accounts.session(cookie);
          if (!user) throw new PartyError('auth', `Masuk ke ${MEREK} dulu.`);
          const tujuan = msg.t === 'join' && rooms.rooms.get(msg.room), pemandu = tujuan && rooms.hostUid(tujuan);
          if (pemandu && friends.isBlocked(pemandu, user.id)) throw new PartyError('tolak', 'Party ini tidak terbuka untukmu.');
          seat = rooms[msg.t](user, msg, send); hadir(user); kabar.kenalkan(seat.room, seat.member);
          return;
        }
        // Tempat yang sudah diambil alih tab lain tidak lagi berhak mengirim.
        if (!seat || seat.member.send !== send) return;
        if ((msg.t === 'chat' || msg.t === 'react') && !chat.take(msg.t === 'react' ? 0.5 : 1)) {
          return msg.t === 'chat' ? send({ t: 'error', code: 'slow', message: 'Pesanmu terlalu cepat. Tunggu sebentar.' }) : undefined;
        }
        if (msg.t === 'daftar-teman') return send({ t: 'teman', list: kabar.teman(conn.uid, seat.room).teman });
        if (msg.t === 'undang') { kabar.undang(seat, msg.id); return send({ t: 'diundang', id: msg.id }); }
        if (msg.t === 'teman') {
          const m = seat.room.members.get(msg.to); if (!m || m.uid === conn.uid) return;
          if (msg.aksi === 'minta') minta({ id: conn.uid, name: seat.member.name }, m.uid);
          if (msg.aksi === 'blokir') { const { other, ...hasil } = friends.block(conn.uid, m.uid); kabar.berubah(conn.uid, other, hasil); keluarkan(conn.uid, other); }
          return;
        }
        rooms.handle(seat.room, seat.member, msg);
        if (msg.t === 'leave') { seat = null; kabar.segarkan(conn.uid); ws.close(1000, 'leave'); }
      } catch (err) {
        if (err instanceof PartyError) send({ t: 'error', code: err.code, message: err.message, fatal: !seat, ...(err.code === 'undang' ? { id: msg.id } : {}) });
        else if (err instanceof AccountError) send({ t: 'error', code: 'teman', message: err.message });
        else { log.error('[ws]', err); send({ t: 'error', code: 'server', message: 'Ada masalah di server kami.' }); }
      }
    });
    ws.on('close', () => { if (seat && seat.member.send === send) rooms.offline(seat.room, seat.member); if (conn) { seat = null; kabar.pergi(conn); } });
  });

  const beat = setInterval(() => {
    for (const ws of wss.clients) { if (!ws.alive) ws.terminate(); else { ws.alive = false; ws.ping(); } }
  }, 25_000);
  const sweep = setInterval(() => rooms.sweep(), 1000);
  const tidy = setInterval(() => {
    accounts.sweep(); kabar.sweep();
    for (const [k, b] of buckets) if (Date.now() - b.at > 600_000) buckets.delete(k);
  }, 300_000);
  server.on('close', () => { clearInterval(beat); clearInterval(sweep); clearInterval(tidy); kabar.close(); accounts.close(); });
  const stop = () => new Promise((r) => { for (const ws of wss.clients) ws.terminate(); server.close(r); server.closeAllConnections(); });
  return { server, wss, rooms, accounts, friends, kabar, youtube, stop };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT) || 8787;
  const app = createApp({ env: { DB_FILE: path.join(ROOT, 'data', 'data.db'), ...process.env } });
  app.server.listen(port, () => console.log(`${MEREK} berjalan di http://localhost:${port}`));
  app.youtube.beranda(); // siapkan daftar videonya sebelum ada yang membuka
  for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => app.stop().then(() => process.exit(0)));
}
