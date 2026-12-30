// Siapa yang sedang membuka Sebelahan, dan undangan party ke teman. Semuanya hanya di memori.
import { PartyError } from './rooms.js';

const URUT = { offline: 0, online: 1, party: 2 };
const ULANG = 60_000, SIMPAN = 20; // undangan yang sama paling cepat dikirim lagi setelah semenit

export class Kabar {
  /** `jeda`: berapa lama status turun ditahan, supaya pindah halaman tidak terlihat seperti pergi. */
  constructor({ friends, rooms, jeda = 10_000 }) { Object.assign(this, { friends, rooms, jeda }); this.conns = new Map(); this.shown = new Map(); this.timers = new Map(); this.invites = new Map(); }

  /** conn: { uid, send, seat() } dengan seat() berisi { room, member } bila sedang duduk di party. */
  datang(conn) { if (!this.conns.has(conn.uid)) this.conns.set(conn.uid, new Set()); this.conns.get(conn.uid).add(conn); this.segarkan(conn.uid); }
  pergi(conn) { const set = this.conns.get(conn.uid); if (!set?.delete(conn)) return; if (!set.size) this.conns.delete(conn.uid); this.segarkan(conn.uid); }
  hitung(uid) { const set = this.conns.get(uid); return !set ? 'offline' : [...set].some((c) => c.seat()) ? 'party' : 'online'; }
  status(uid) { return this.shown.get(uid) || 'offline'; }
  segarkan(uid) {
    const baru = this.hitung(uid); clearTimeout(this.timers.get(uid)); this.timers.delete(uid);
    if (URUT[baru] >= URUT[this.status(uid)]) return this.umumkan(uid, baru);
    this.timers.set(uid, setTimeout(() => { this.timers.delete(uid); this.umumkan(uid, this.hitung(uid)); }, this.jeda).unref());
  }
  umumkan(uid, status) {
    if (status === this.status(uid)) return;
    if (status === 'offline') this.shown.delete(uid); else this.shown.set(uid, status);
    for (const f of this.friends.friendIds(uid)) this.kirim(f.uid, { t: 'kabar', jenis: 'status', id: f.id, status });
  }
  kirim(uid, msg) { for (const c of this.conns.get(uid) || []) c.send(msg); }

  /** Daftar teman untuk satu orang, tanpa id akun. `room`: tandai siapa yang sudah ada di sana. */
  teman(uid, room = null) {
    const list = this.friends.list(uid), buka = ({ uid: other, ...x }) => x;
    return { teman: list.teman.map((x) => ({ ...buka(x), status: this.status(x.uid), ...(room ? { disini: room.online.some((m) => m.uid === x.uid) } : {}) })), masuk: list.masuk.map(buka), keluar: list.keluar.map(buka), blokir: list.blokir };
  }
  /** Memberi tahu kedua pihak bahwa hubungannya berubah, di halaman Friends maupun di party yang sama. */
  berubah(uid, other, { tell, rel, dari = '' } = {}) {
    this.kirim(uid, { t: 'kabar', jenis: 'teman', permintaan: this.friends.incoming(uid) }); this.hubungan(uid, other);
    if (!other || !tell) return;
    this.kirim(other, { t: 'kabar', jenis: 'teman', permintaan: this.friends.incoming(other), ...(rel === 'sent' ? { dari } : {}) }); this.hubungan(other, uid);
  }
  hubungan(uid, other) {
    if (!other) return;
    for (const c of this.conns.get(uid) || []) { const s = c.seat(), m = s && [...s.room.members.values()].find((x) => x.uid === other); if (m) c.send({ t: 'hubungan', list: { [m.id]: this.friends.relation(uid, other) } }); }
  }
  /** Saat seseorang duduk: ia tahu hubungannya dengan semua orang di sana, dan sebaliknya. */
  kenalkan(room, me) {
    const list = {};
    for (const m of room.members.values()) {
      if (m.id === me.id) continue;
      const rel = this.friends.relation(me.uid, m.uid); if (rel !== 'none') list[m.id] = rel;
      const balik = this.friends.relation(m.uid, me.uid); if (balik !== 'none' && m.online) m.send({ t: 'hubungan', awal: true, list: { [me.id]: balik } });
    }
    me.send({ t: 'hubungan', awal: true, list });
    this.abaikan(me.uid, room.id);
  }

  undang({ room, member }, id) {
    const f = typeof id === 'string' && this.friends.friendIds(member.uid).find((x) => x.id === id), now = this.rooms.now();
    if (!f) throw new PartyError('undang', 'Kamu hanya bisa mengundang orang di daftar temanmu.');
    if (room.online.some((m) => m.uid === f.uid)) throw new PartyError('undang', 'Dia sudah ada di party ini.');
    if (!this.invites.has(f.uid)) this.invites.set(f.uid, new Map());
    const box = this.invites.get(f.uid), old = box.get(room.id);
    if (old && now - old.at < ULANG) throw new PartyError('undang', 'Undangannya sudah sampai. Kamu bisa mengirimnya lagi satu menit lagi.');
    box.delete(room.id); box.set(room.id, { at: now, uid: member.uid, name: member.name, seat: member.seat, baru: true });
    while (box.size > SIMPAN) box.delete(box.keys().next().value);
    this.kirim(f.uid, { t: 'kabar', jenis: 'undangan', undangan: this.undangan(f.uid).find((x) => x.room === room.id) });
  }
  /** Undangan yang partynya masih ada dan pengirimnya masih teman. */
  undangan(uid) {
    const out = [];
    for (const [room, v] of this.invites.get(uid) || []) {
      const r = this.rooms.rooms.get(room);
      if (!r || this.friends.relation(uid, v.uid) !== 'friend') { this.abaikan(uid, room); continue; }
      if (v.baru) out.push({ room, name: v.name, seat: v.seat, title: r.video.title, service: r.video.service });
    }
    return out.reverse();
  }
  /** Ditutup atau sudah diikuti. Waktunya tetap diingat supaya batas kirim ulang berlaku. */
  abaikan(uid, room) {
    const box = this.invites.get(uid), v = box?.get(room); if (!v) return;
    if (this.rooms.rooms.has(room)) v.baru = false; else box.delete(room);
    if (!box.size) this.invites.delete(uid);
  }
  sweep() { for (const [uid, box] of this.invites) for (const room of [...box.keys()]) if (!this.rooms.rooms.has(room)) this.abaikan(uid, room); }
  close() { for (const t of this.timers.values()) clearTimeout(t); this.timers.clear(); }
}
