// Ruang party yang tersimpan di database, supaya semua mesin melihat ruang yang sama. Aturannya tetap di rooms.js.
import { PartyError, pulihkan, Rooms, RULES, simpan, waktuBangun } from './rooms.js';

export class Ruang {
  constructor({ db, pos, now = Date.now }) { Object.assign(this, { db, pos, now, antre: new Map() }); }

  async buat(user, msg) {
    const rooms = new Rooms({ now: this.now }), room = rooms.open(user, msg);
    if ((await this.db.satu('SELECT count(*)::int AS n FROM ruang')).n >= RULES.maxRooms) throw new PartyError('full', 'Server sedang penuh. Coba lagi beberapa menit lagi.');
    await this.db.q('INSERT INTO ruang(id,isi,pemandu,bangun) VALUES($1,$2,$3,$4)', [room.id, simpan(room), rooms.hostUid(room), waktuBangun(room)]); return room;
  }

  /** Menjalankan `fn(room, rooms, kirim)` sendirian untuk ruang itu, di mesin mana pun. `room` null bila partynya sudah berakhir. */
  ubah(id, fn) {
    // Giliran per ruang di mesin ini menjaga urutan pesan; kunci baris di database menjaganya antarmesin.
    const giliran = (this.antre.get(id) || Promise.resolve()).catch(() => {}).then(() => this.db.tx((q) => this.kerjakan(q, id, fn)));
    this.antre.set(id, giliran); giliran.catch(() => {}).finally(() => { if (this.antre.get(id) === giliran) this.antre.delete(id); });
    return giliran;
  }
  async kerjakan(q, id, fn) {
    const [baris] = await q('SELECT isi FROM ruang WHERE id=$1 FOR UPDATE', [id]), { rooms, room, kirim, surat } = this.buka(baris);
    const hasil = fn(room, rooms, kirim);
    if (baris && !rooms.rooms.has(id)) await q('DELETE FROM ruang WHERE id=$1', [id]);
    else if (room) { const isi = simpan(room); if (isi !== baris.isi) await q('UPDATE ruang SET isi=$2, pemandu=$3, bangun=$4 WHERE id=$1', [id, isi, rooms.hostUid(room), waktuBangun(room)]); }
    // Dikirim bersama penyimpanannya: urutannya sama untuk semua orang, dan batal bila penyimpanannya batal.
    await this.pos.kirim([...surat.values()], q); return hasil;
  }
  buka(baris) {
    const surat = new Map(), pengirim = new Map(), rooms = new Rooms({ now: this.now });
    const kirim = (conn) => {
      // Disalin saat dikirim, karena isi ruangnya masih bisa berubah sesudahnya.
      if (!pengirim.has(conn)) pengirim.set(conn, Object.assign((msg) => { if (surat.has(msg)) surat.get(msg)[1].push(conn); else surat.set(msg, ['c', [conn], JSON.parse(JSON.stringify(msg))]); }, { conn }));
      return pengirim.get(conn);
    };
    let room = null; if (baris) { room = pulihkan(baris.isi, kirim); rooms.rooms.set(room.id, room); rooms.sweep(); if (!rooms.rooms.has(room.id)) room = null; }
    return { rooms, room, kirim, surat };
  }
  /** Hanya membaca, tanpa mengunci. */
  async baca(id, fn) { const baris = typeof id === 'string' && await this.db.satu('SELECT isi FROM ruang WHERE id=$1', [id]), { room, rooms } = this.buka(baris); return fn(room, rooms); }
  info(id) { return this.baca(id, (room, rooms) => room && rooms.info(id)); }
}
