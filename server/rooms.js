// Aturan ruang party. Tidak tahu apa-apa soal jaringan: menerima `send` dan `now` dari luar.
import { randomBytes } from 'node:crypto';
import { REAKSI } from '../shared/reaksi.js';
import { openService, resolveVideo } from '../shared/services.js';
import { targetPosition } from '../shared/sync.js';

export const RULES = {
  maxMembers: 30, maxMedia: 8, maxRooms: 5000, chatKeep: 100, chatLen: 500, nameLen: 24,
  aba: 5000, holdMax: 10_000, holdCooldown: 30_000, grace: 15_000, emptyTtl: 30 * 60_000,
};
const SALAH_LINK = 'Link itu tidak didukung. Salin alamat video dari salah satu layanan yang didukung.';
const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

export function randomId(len) {
  let out = '';
  while (out.length < len) for (const b of randomBytes(len * 2)) {
    if (b < 248 && out.length < len) out += ALPHABET[b % ALPHABET.length];
  }
  return out;
}
export const cleanText = (v, max) => (typeof v === 'string'
  ? [...v.replace(/[\u0000-\u0009\u000b-\u001f\u007f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').trim()].slice(0, max).join('') : '');
const cleanName = (v) => cleanText(v, RULES.nameLen).replace(/\s+/g, ' ') || 'Tamu';
const cleanSeat = (v) => (Number.isInteger(v) && v >= 0 && v < 6 ? v : 0);
const cleanPos = (v) => (Number.isFinite(v) && v >= 0 && v < 86_400 * 2 ? v : null);
const formatWaktu = (s) => {
  const n = Math.max(0, Math.floor(s)), j = Math.floor(n / 3600), dua = (x) => String(x).padStart(2, '0');
  return `${j ? `${j}:` : ''}${j ? dua(Math.floor(n / 60) % 60) : Math.floor(n / 60)}:${dua(n % 60)}`;
};

export class PartyError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

class Room {
  constructor(id, video, playback, locked, now) {
    Object.assign(this, { id, video, locked, createdAt: now, hostId: null, members: new Map(), chat: [], emptySince: now, holdSince: 0 });
    this.playback = { rev: 1, hold: false, at: now, ...playback };
  }
  get online() { return [...this.members.values()].filter((m) => m.online); }
}

/** Ruang sebagai teks untuk disimpan. Pengirim pesan tiap orang diganti nama soketnya. */
export const simpan = (room) => JSON.stringify({ ...room, members: [...room.members.values()].map(({ send, ...m }) => ({ ...m, conn: send?.conn ?? null })) });
export function pulihkan(teks, kirim) {
  const { members, ...isi } = JSON.parse(teks), room = Object.assign(Object.create(Room.prototype), isi);
  room.members = new Map(members.map(({ conn, ...m }) => [m.id, { ...m, send: conn ? kirim(conn) : () => {} }])); return room;
}
/** Kapan `sweep` berikutnya perlu dijalankan untuk ruang ini, atau null. */
export function waktuBangun(room) {
  const saat = room.holdSince ? [room.holdSince + RULES.holdMax] : [];
  if (room.online.length) for (const m of room.members.values()) { if (!m.online) saat.push(m.offlineAt + RULES.grace); } else if (room.emptySince) saat.push(room.emptySince + RULES.emptyTtl);
  return saat.length ? Math.min(...saat) : null;
}

const publicMember = (room, m) => ({
  id: m.id, name: m.name, seat: m.seat, host: m.id === room.hostId, cam: m.cam, mic: m.mic, buffering: m.buffering, ad: m.ad, online: m.online, session: m.session,
});

export class Rooms {
  constructor({ now = Date.now } = {}) { this.rooms = new Map(); this.now = now; }

  info(id) {
    const r = this.rooms.get(id);
    if (!r) return null;
    const p = r.playback;
    return { id, video: r.video, playing: p.playing, position: targetPosition(p, this.now()), locked: r.locked, count: r.online.length, host: r.members.get(r.hostId)?.name || '', seats: r.online.sort((a, b) => (b.id === r.hostId) - (a.id === r.hostId)).slice(0, 6).map((m) => m.seat) };
  }

  /** `user` berasal dari sesi akun yang sudah diperiksa server, bukan dari pesan klien. */
  create(user, msg, send) { return this.enter(this.open(user, msg), user, send); }

  /** Membuka ruang tanpa langsung masuk; pembuatnya tetap menjadi pemegang kendali saat ia datang. */
  open(user, msg) {
    if (this.rooms.size >= RULES.maxRooms) throw new PartyError('full', 'Server sedang penuh. Coba lagi beberapa menit lagi.');
    const video = msg.url === undefined ? openService(msg.service) : resolveVideo(msg.url);
    if (!video) throw new PartyError('video', SALAH_LINK);
    video.title = video.title || cleanText(msg.title, 120);
    const now = this.now();
    let id; do id = randomId(10); while (this.rooms.has(id));
    const room = new Room(id, video, { playing: msg.playing === true, position: cleanPos(msg.position) ?? 0 }, msg.locked === true, now);
    room.owner = user.id;
    this.rooms.set(id, room);
    return room;
  }

  join(user, msg, send) {
    const room = this.rooms.get(typeof msg.room === 'string' ? msg.room : '');
    if (!room) throw new PartyError('gone', 'Party ini sudah berakhir, atau link-nya salah.');
    return this.lanjut(room, user, msg, send) || this.enter(room, user, send);
  }
  /** Berpindah soket tanpa terlihat keluar: sesi, kamera, dan mikrofonnya tetap jalan. */
  lanjut(room, user, msg, send) {
    const m = typeof msg.lanjut === 'string' && [...room.members.values()].find((x) => x.uid === user.id && x.online && x.session === msg.lanjut);
    if (!m) return null;
    m.send = send; send({ t: 'joined', lanjut: true, you: m.id, room: room.id, serverTime: this.now() }); return { room, member: m };
  }

  enter(room, user, send) {
    let m = [...room.members.values()].find((x) => x.uid === user.id);
    const returning = !!m;
    if (!m) {
      if (room.members.size >= RULES.maxMembers) throw new PartyError('full', `Party ini penuh. Batasnya ${RULES.maxMembers} orang.`);
      m = { id: randomId(8), uid: user.id, joinedAt: this.now(), holdBlockedUntil: 0 };
      room.members.set(m.id, m);
    } else if (m.online && m.send !== send) m.send({ t: 'error', code: 'replaced', message: 'Party ini terbuka di tab lain.' });
    Object.assign(m, { name: cleanName(user.name), seat: cleanSeat(user.seat), cam: false, mic: false, buffering: false, ad: false, online: true, offlineAt: 0, send, session: randomId(8) });
    const old = room.members.get(room.hostId);
    if (!old || room.owner === user.id) {
      room.hostId = m.id;
      if (room.owner === user.id) room.owner = null;
      if (old && old !== m) this.announce(room, old);
    }
    room.emptySince = 0;
    send({
      t: 'joined', you: m.id, room: room.id, video: room.video, playback: room.playback, locked: room.locked,
      members: [...room.members.values()].map((x) => publicMember(room, x)), chat: room.chat, serverTime: this.now(),
    });
    this.announce(room, m, m.id);
    if (!returning) this.system(room, `${m.name} bergabung`);
    return { room, member: m };
  }

  broadcast(room, msg, except) {
    for (const m of room.members.values()) if (m.online && m.id !== except) m.send(msg);
  }
  announce(room, m, except) { this.broadcast(room, { t: 'member', member: publicMember(room, m) }, except); }
  system(room, text) { this.pushChat(room, { id: randomId(8), at: this.now(), system: true, text }); }
  pushChat(room, entry) {
    room.chat.push(entry);
    if (room.chat.length > RULES.chatKeep) room.chat.shift();
    this.broadcast(room, { t: 'chat', entry });
  }
  setPlayback(room, patch, by) {
    room.playback = { ...room.playback, ...patch, rev: room.playback.rev + 1 };
    this.broadcast(room, { t: 'play', playback: room.playback, by });
  }
  mayControl(room, m) { return !room.locked || m.id === room.hostId; }

  handle(room, m, msg) {
    const now = this.now();
    switch (msg.t) {
      case 'play': {
        const position = cleanPos(msg.position);
        if (position === null || typeof msg.playing !== 'boolean') return;
        if (!this.mayControl(room, m)) return m.send({ t: 'play', playback: room.playback, denied: true });
        // Aksi yang dibuat untuk video sebelumnya tidak boleh mengubah video sekarang.
        if (msg.videoId !== undefined && msg.videoId !== room.video.videoId) return;
        const at = Number.isFinite(msg.at) ? Math.min(now, Math.max(now - 3000, msg.at)) : now;
        const prevPlaying = room.playback.playing;
        const prevPos = targetPosition(room.playback, at);
        const delta = position - prevPos;
        const geser = Math.abs(delta) >= 2 || (msg.geser === true && Math.abs(delta) >= 0.5);
        const waktu = formatWaktu(position);
        let kabar = '';
        // Filmnya diputar sendiri-sendiri di tab layanan: beri hitungan supaya semua menekan putar bersamaan.
        if (msg.aba === true && msg.playing) {
          room.holdSince = 0;
          this.setPlayback(room, { playing: true, position, at: now + RULES.aba, hold: false }, m.id);
          kabar = `${m.name} memutar video (${waktu})`;
        } else {
          const hold = room.playback.hold && msg.playing;
          if (!hold) room.holdSince = 0;
          this.setPlayback(room, { playing: msg.playing, position: position + (msg.playing && !hold ? (now - at) / 1000 : 0), at: now, hold }, m.id);
          if (msg.playing !== prevPlaying) {
            kabar = geser
              ? `${m.name} ${msg.playing ? 'memutar video dari' : 'menjeda video di'} ${waktu}`
              : `${m.name} ${msg.playing ? 'memutar video' : 'menjeda video'} (${waktu})`;
          } else if (geser) {
            kabar = `${m.name} ${delta > 0 ? 'memajukan video ke' : 'memundurkan video ke'} ${waktu}`;
          }
        }
        if (kabar) {
          const sama = room.lastPlayLog && room.lastPlayLog.by === m.id && room.lastPlayLog.text === kabar && now - room.lastPlayLog.at < 1500;
          if (!sama) { room.lastPlayLog = { by: m.id, text: kabar, at: now }; this.system(room, kabar); }
        }
        return;
      }
      case 'video': {
        const video = msg.url === undefined && cleanText(msg.title, 120) ? { ...room.video, title: '' } : resolveVideo(msg.url);
        if (!video) return m.send({ t: 'error', code: 'video', message: SALAH_LINK });
        if (!this.mayControl(room, m)) return m.send({ t: 'video', video: room.video, playback: room.playback, denied: true });
        // Link yang menyusul judulnya: judul yang sudah ditulis tetap dipakai.
        const title = video.title || cleanText(msg.title, 120) || (!room.video.videoId && video.service === room.video.service ? room.video.title : '');
        if (video.service === room.video.service && video.videoId === room.video.videoId) {
          if (title && title !== room.video.title) { room.video.title = title; this.broadcast(room, { t: 'title', title }); }
          return;
        }
        room.video = { ...video, title };
        room.holdSince = 0;
        for (const x of room.members.values()) { x.buffering = false; x.ad = false; }
        room.playback = { rev: room.playback.rev + 1, playing: msg.playing !== false, position: cleanPos(msg.position) ?? 0, at: now, hold: false };
        this.broadcast(room, { t: 'video', video: room.video, playback: room.playback, by: m.id });
        return this.system(room, `${m.name} ${title ? `memutar ${title}` : 'mengganti video'}`);
      }
      case 'chat': {
        const text = cleanText(msg.text, RULES.chatLen);
        if (text) this.pushChat(room, { id: randomId(8), at: now, from: m.id, name: m.name, seat: m.seat, text });
        return;
      }
      case 'react':
        if (typeof msg.kode === 'string' && Object.hasOwn(REAKSI, msg.kode)) this.broadcast(room, { t: 'react', from: m.id, kode: msg.kode });
        return;
      case 'typing': return this.broadcast(room, { t: 'typing', from: m.id, on: msg.on === true }, m.id);
      case 'buffering': {
        const on = msg.on === true;
        if (m.buffering === on) return;
        m.buffering = on;
        this.announce(room, m);
        return this.updateHold(room);
      }
      case 'ad': {
        const on = msg.on === true;
        if (m.ad === on) return;
        m.ad = on; if (on) m.buffering = false;
        this.announce(room, m);
        return this.updateHold(room);
      }
      case 'media': {
        const cam = msg.cam === true, mic = msg.mic === true;
        const others = room.online.filter((x) => x.id !== m.id && (x.cam || x.mic)).length;
        if ((cam || mic) && !m.cam && !m.mic && others >= RULES.maxMedia) {
          return m.send({ t: 'error', code: 'media', message: `Paling banyak ${RULES.maxMedia} orang bisa menyalakan kamera atau mikrofon sekaligus.` });
        }
        m.cam = cam; m.mic = mic;
        return this.announce(room, m);
      }
      case 'signal': {
        const to = room.members.get(msg.to);
        if (to && to.online && to.id !== m.id && msg.data && typeof msg.data === 'object') to.send({ t: 'signal', from: m.id, data: msg.data });
        return;
      }
      case 'lock':
        if (m.id !== room.hostId || typeof msg.on !== 'boolean' || room.locked === msg.on) return;
        room.locked = msg.on;
        this.broadcast(room, { t: 'lock', on: msg.on });
        return this.system(room, msg.on ? `${m.name} mengunci kontrol putar` : `${m.name} membuka kontrol putar untuk semua orang`);
      case 'leave': return this.remove(room, m);
    }
  }

  /** Menahan semua orang sebentar saat ada yang tersendat, dengan batas waktu. */
  updateHold(room) {
    const now = this.now();
    const stuck = [...room.members.values()].some((m) => m.online && m.buffering && now >= m.holdBlockedUntil);
    const p = room.playback;
    if (stuck && !p.hold && p.playing && room.online.length > 1) {
      room.holdSince = now;
      this.setPlayback(room, { position: targetPosition(p, now), at: now, hold: true });
    } else if (!stuck && p.hold) {
      room.holdSince = 0;
      this.setPlayback(room, { at: now, hold: false });
    }
  }

  offline(room, m) {
    if (!room.members.has(m.id) || !m.online) return;
    Object.assign(m, { online: false, offlineAt: this.now(), cam: false, mic: false, buffering: false, ad: false });
    this.announce(room, m);
    this.updateHold(room);
    if (!room.online.length) room.emptySince = this.now();
  }

  remove(room, m) {
    if (!room.members.delete(m.id)) return;
    this.broadcast(room, { t: 'left', id: m.id });
    if (room.hostId === m.id) {
      const next = [...room.members.values()].sort((a, b) => b.online - a.online || a.joinedAt - b.joinedAt)[0];
      room.hostId = next ? next.id : null;
      if (next) this.announce(room, next);
    }
    this.system(room, `${m.name} keluar`);
    m.online = false;
    this.updateHold(room);
    if (!room.online.length) room.emptySince = room.emptySince || this.now();
  }

  /** Mengeluarkan orang yang diblokir pemandu party. Soketnya tidak bisa mengirim apa pun lagi ke ruang ini. */
  kick(room, m) {
    m.send({ t: 'error', code: 'tolak', message: 'Party ini tidak terbuka untukmu.', fatal: true });
    m.send = () => {}; this.remove(room, m);
  }
  hostUid(room) { return room.members.get(room.hostId)?.uid || room.owner; }

  /** Dipanggil berkala oleh server. */
  sweep() {
    const now = this.now();
    for (const room of this.rooms.values()) {
      if (room.holdSince && now - room.holdSince >= RULES.holdMax) {
        for (const m of room.members.values()) if (m.buffering) m.holdBlockedUntil = now + RULES.holdCooldown;
        this.updateHold(room);
      }
      if (room.online.length) {
        for (const m of [...room.members.values()]) if (!m.online && now - m.offlineAt >= RULES.grace) this.remove(room, m);
      } else if (room.emptySince && now - room.emptySince >= RULES.emptyTtl) this.rooms.delete(room.id);
    }
  }
}
