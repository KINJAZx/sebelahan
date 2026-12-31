// Siapa yang sedang membuka Sebelahan, dan undangan party ke teman. Tersimpan di database supaya sama di semua mesin.
import { hilang } from './db.js';
import { PartyError } from './rooms.js';

const URUT = { offline: 0, online: 1, party: 2 };
const ULANG = 60_000, SIMPAN = 20; // undangan yang sama paling cepat dikirim lagi setelah semenit

export class Kabar {
  /** `jeda`: berapa lama status turun ditahan, supaya pindah halaman tidak terlihat seperti pergi. */
  constructor({ db, pos, friends, ruang, now = Date.now, jeda = 10_000 }) { Object.assign(this, { db, pos, friends, ruang, now, jeda }); }
  kirim(uid, msg) { return this.pos.kirim([['u', uid, msg]]); }

  /** Menandai soket ini duduk di sebuah ruang, atau tidak lagi (`room` null). Satu akun hanya punya satu kursi per ruang. */
  async duduk(uid, conn, room) {
    if (room) await this.db.q('UPDATE sambungan SET ruang=NULL WHERE uid=$1 AND ruang=$2 AND conn<>$3', [uid, room, conn]);
    await this.db.q('UPDATE sambungan SET ruang=$2 WHERE conn=$1', [conn, room]); await this.segarkan(uid);
  }
  async berdiri(uid, room) { await this.db.q('UPDATE sambungan SET ruang=NULL WHERE uid=$1 AND ruang=$2', [uid, room]); await this.segarkan(uid); }
  async pergi(uid, conn) { await this.db.q('DELETE FROM sambungan WHERE conn=$1', [conn]); await this.segarkan(uid); }

  /** Status naik langsung diumumkan. Status turun menunggu `jeda`, lalu diselesaikan `turunkan`. */
  async segarkan(uid, saatnya = false) {
    let ganti = null;
    try {
      await this.db.tx(async (q) => {
        await q("INSERT INTO hadir(uid,status) VALUES($1,'offline') ON CONFLICT DO NOTHING", [uid]);
        const [lama] = await q('SELECT status, turun FROM hadir WHERE uid=$1 FOR UPDATE', [uid]), [s] = await q('SELECT count(*)::int AS n, count(ruang)::int AS duduk FROM sambungan WHERE uid=$1', [uid]);
        const baru = s.duduk ? 'party' : s.n ? 'online' : 'offline', now = this.now();
        if (URUT[baru] < URUT[lama.status] && !(saatnya && lama.turun && lama.turun <= now)) { if (!saatnya) await q('UPDATE hadir SET turun=$2 WHERE uid=$1', [uid, now + this.jeda]); return; }
        await q('UPDATE hadir SET status=$2, turun=NULL WHERE uid=$1', [uid, baru]); if (baru !== lama.status) ganti = baru;
      });
    } catch (err) { if (hilang(err)) return; throw err; }
    if (ganti) await this.pos.kirim((await this.friends.friendIds(uid)).map((f) => ['u', f.uid, { t: 'kabar', jenis: 'status', id: f.id, status: ganti }]));
  }
  async turunkan() { for (const { uid } of await this.db.q('SELECT uid FROM hadir WHERE turun<=$1 LIMIT 100', [this.now()])) await this.segarkan(uid, true); }

  /** Daftar teman untuk satu orang, tanpa id akun. `room`: tandai siapa yang sudah ada di sana. */
  async teman(uid, room = null) {
    const list = await this.friends.list(uid), buka = ({ uid: other, ...x }) => x;
    const status = new Map((await this.db.q('SELECT uid, status FROM hadir WHERE uid=ANY($1)', [list.teman.map((x) => x.uid)])).map((h) => [h.uid, h.status]));
    const disini = room && await this.ruang.baca(room, (r) => new Set(r?.online.map((m) => m.uid)));
    return { teman: list.teman.map((x) => ({ ...buka(x), status: status.get(x.uid) || 'offline', ...(room ? { disini: disini.has(x.uid) } : {}) })), masuk: list.masuk.map(buka), keluar: list.keluar.map(buka), blokir: list.blokir };
  }
  /** Memberi tahu kedua pihak bahwa hubungannya berubah, di halaman Teman maupun di party yang sama. */
  async berubah(uid, other, { tell, rel, dari = '' } = {}) {
    const surat = [['u', uid, { t: 'kabar', jenis: 'teman', permintaan: await this.friends.incoming(uid) }], ...await this.hubungan(uid, other)];
    if (other && tell) surat.push(['u', other, { t: 'kabar', jenis: 'teman', permintaan: await this.friends.incoming(other), ...(rel === 'sent' ? { dari } : {}) }], ...await this.hubungan(other, uid));
    await this.pos.kirim(surat);
  }
  async hubungan(uid, other) {
    if (!other) return [];
    const surat = [];
    for (const { conn, ruang } of await this.db.q('SELECT conn, ruang FROM sambungan WHERE uid=$1 AND ruang IS NOT NULL', [uid])) {
      const m = await this.ruang.baca(ruang, (r) => r && [...r.members.values()].find((x) => x.uid === other)); if (m) surat.push(['c', [conn], { t: 'hubungan', list: { [m.id]: await this.friends.relation(uid, other) } }]);
    }
    return surat;
  }
  /** Saat seseorang duduk: ia tahu hubungannya dengan semua orang di sana, dan sebaliknya. */
  async kenalkan(room, id, uid, conn) {
    const orang = await this.ruang.baca(room, (r) => (r ? [...r.members.values()].filter((m) => m.id !== id).map((m) => ({ id: m.id, uid: m.uid, conn: m.online && m.send.conn })) : [])), rel = await this.friends.antara(uid, orang.map((m) => m.uid));
    const list = {}, surat = [];
    for (const m of orang) {
      const [maju, balik] = rel.get(m.uid); if (maju !== 'none') list[m.id] = maju;
      if (balik !== 'none' && m.conn) surat.push(['c', [m.conn], { t: 'hubungan', awal: true, list: { [id]: balik } }]);
    }
    await this.pos.kirim([['c', [conn], { t: 'hubungan', awal: true, list }], ...surat]);
    await this.abaikan(uid, room);
  }

  /** dari: { room, uid, name, seat } */
  async undang(dari, id) {
    const f = typeof id === 'string' && (await this.friends.friendIds(dari.uid)).find((x) => x.id === id), now = this.now();
    if (!f) throw new PartyError('undang', 'Kamu hanya bisa mengundang orang di daftar temanmu.');
    if (await this.ruang.baca(dari.room, (r) => r?.online.some((m) => m.uid === f.uid))) throw new PartyError('undang', 'Dia sudah ada di party ini.');
    const [baru] = await this.db.q(`INSERT INTO undangan(uid,ruang,dari,name,seat,at,baru) VALUES($1,$2,$3,$4,$5,$6,TRUE)
      ON CONFLICT(uid,ruang) DO UPDATE SET dari=$3, name=$4, seat=$5, at=$6, baru=TRUE WHERE undangan.at<=$7 RETURNING uid`, [f.uid, dari.room, dari.uid, dari.name, dari.seat, now, now - ULANG]);
    if (!baru) throw new PartyError('undang', 'Undangannya sudah sampai. Kamu bisa mengirimnya lagi satu menit lagi.');
    await this.db.q('DELETE FROM undangan WHERE uid=$1 AND ruang NOT IN (SELECT ruang FROM undangan WHERE uid=$1 ORDER BY at DESC LIMIT $2)', [f.uid, SIMPAN]);
    const undangan = (await this.undangan(f.uid)).find((x) => x.room === dari.room);
    if (undangan) await this.kirim(f.uid, { t: 'kabar', jenis: 'undangan', undangan });
  }
  /** Undangan yang partynya masih ada dan pengirimnya masih teman. */
  async undangan(uid) {
    const semua = await this.db.q('SELECT ruang, dari, name, seat FROM undangan WHERE uid=$1 AND baru ORDER BY at DESC', [uid]), rel = await this.friends.antara(uid, semua.map((v) => v.dari)), out = [];
    for (const v of semua) {
      const video = rel.get(v.dari)[0] === 'friend' && await this.ruang.baca(v.ruang, (r) => r?.video);
      if (video) out.push({ room: v.ruang, name: v.name, seat: v.seat, title: video.title, service: video.service }); else await this.abaikan(uid, v.ruang);
    }
    return out;
  }
  /** Ditutup atau sudah diikuti. Waktunya tetap diingat supaya batas kirim ulang berlaku. */
  abaikan(uid, room) { return this.db.q('UPDATE undangan SET baru=FALSE WHERE uid=$1 AND ruang=$2', [uid, room]); }
}
