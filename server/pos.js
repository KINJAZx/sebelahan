// Kotak pesan antarmesin. Orang di satu party bisa tersambung ke mesin yang berbeda, jadi setiap pesan diumumkan lewat database
// dan setiap mesin meneruskannya ke soket yang ada padanya.
import { randomId } from './rooms.js';

const MUAT = 7500; // batas satu pengumuman Postgres 8000 byte; yang lebih besar dititipkan di tabel
const HIDUP = 40_000; // mesin yang diam selama ini dianggap mati

export class Pos {
  /** soket: { uid, send, tutup(kode) } */
  constructor({ db, now, log }) { Object.assign(this, { db, now, log, id: randomId(10), soket: new Map(), baris: Promise.resolve(), dicek: 0 }); }

  /** Memastikan mesin ini benar-benar sedang mendengarkan. */
  async siap() {
    const now = Date.now();
    if (this.saluran && now - this.dicek > 20_000) { this.dicek = now; await (await this.saluran)?.cek(); }
    if (!this.saluran) {
      this.dicek = now;
      this.saluran = this.db.dengar((isi) => { this.baris = this.baris.then(() => this.terima(isi)).catch((err) => this.log.error('[pos]', err)); }, () => this.terputus());
      this.saluran.catch(() => { this.saluran = null; });
    }
    await this.saluran;
  }
  terputus() { this.saluran = null; this.putuskan(1012); }
  /** Browser menyambung lagi sendiri dan menerima keadaan terbaru. */
  putuskan(kode) { for (const s of this.soket.values()) s.tutup(kode); }

  /** surat: ['c', [soket], pesan], ['u', akun, pesan], atau ['x', akun] untuk memutus semua soketnya. */
  async kirim(surat, q) {
    if (!surat.length) return;
    let isi = JSON.stringify(surat);
    if (Buffer.byteLength(isi) > MUAT) { const id = randomId(16); await (q || ((s, x) => this.db.q(s, x)))('INSERT INTO kiriman(id,isi,at) VALUES($1,$2,$3)', [id, isi, this.now()]); isi = id; }
    await this.db.umumkan(isi, q);
  }
  async terima(isi) {
    if (isi[0] !== '[') { if (!this.soket.size) return; isi = (await this.db.satu('SELECT isi FROM kiriman WHERE id=$1', [isi]))?.isi; if (!isi) return; }
    for (const [jenis, tujuan, pesan] of JSON.parse(isi)) {
      if (jenis === 'c') for (const c of tujuan) this.soket.get(c)?.send(pesan);
      else for (const s of this.soket.values()) if (s.uid === tujuan) { if (jenis === 'x') s.tutup(4001); else s.send(pesan); }
    }
  }

  async pasang(soket) {
    if (!this.terdaftar) { await (this.mendaftar ||= this.db.q('INSERT INTO mesin(id,at) VALUES($1,$2) ON CONFLICT(id) DO UPDATE SET at=$2', [this.id, this.now()]).finally(() => { this.mendaftar = null; })); this.terdaftar = true; }
    const conn = `${this.id}${randomId(10)}`; this.soket.set(conn, soket);
    try { await this.db.q('INSERT INTO sambungan(conn,mesin,uid) VALUES($1,$2,$3)', [conn, this.id, soket.uid]); } catch (err) { this.soket.delete(conn); throw err; }
    return conn;
  }
  /** Mesin yang mati mendadak tidak sempat berpamitan. Mengembalikan sambungan yang ditinggalkannya. */
  async denyut() {
    const now = this.now();
    if (this.soket.size) {
      const [masih] = await this.db.q('UPDATE mesin SET at=$2 WHERE id=$1 RETURNING id', [this.id, now]);
      // Mesin ini sempat dianggap mati, jadi tempat duduknya sudah dilepas: semua soket perlu masuk lagi.
      if (!masih && this.terdaftar) { this.terdaftar = false; this.putuskan(1012); }
    }
    await this.db.q('DELETE FROM mesin WHERE at<$1', [now - HIDUP]); await this.db.q('DELETE FROM kiriman WHERE at<$1', [now - 60_000]);
    return this.db.q('DELETE FROM sambungan s WHERE NOT EXISTS(SELECT 1 FROM mesin m WHERE m.id=s.mesin) RETURNING conn, uid, ruang');
  }
  async tutup() { await (await this.saluran?.catch(() => null))?.tutup(); this.saluran = null; }
}
