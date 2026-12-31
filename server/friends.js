// Pertemanan dan blokir. Klien hanya mengenal id hubungan, tidak pernah id akun atau email orang lain.
import { AccountError } from './accounts.js';
import { randomId } from './rooms.js';

export const BATAS = { teman: 200, terkirim: 50 };
const pasang = (x, y) => (x < y ? [x, y] : [y, x]);
const salah = (pesan, status = 400) => new AccountError(null, pesan, status);
/** Hubungan `f` dari sisi `uid`: none, sent, incoming, atau friend. */
const nilai = (f, uid) => (!f ? 'none' : f.accepted_at ? 'friend' : f.asked_by === uid ? 'sent' : f.hidden ? 'none' : 'incoming');

export class Friends {
  // `hidden`: permintaan yang ditolak atau datang dari orang yang diblokir. Penerimanya tidak melihatnya, pengirimnya tidak diberi tahu.
  constructor(db, { now = Date.now } = {}) { this.db = db; this.now = now; }
  async hitung(syarat, uid) { return (await this.db.satu(`SELECT count(*)::int AS n FROM friends WHERE ${syarat}`, [uid])).n; }
  all(uid) { return this.db.q('SELECT f.*, u.id AS uid, u.name, u.seat FROM friends f JOIN users u ON u.id=CASE WHEN f.a=$1 THEN f.b ELSE f.a END WHERE f.a=$1 OR f.b=$1 ORDER BY lower(u.name), f.id', [uid]); }

  async isBlocked(uid, target) { return !!await this.db.satu('SELECT id FROM blocks WHERE uid=$1 AND target=$2', [uid, target]); }
  between(x, y) { return this.db.satu('SELECT * FROM friends WHERE a=$1 AND b=$2', pasang(x, y)); }
  /** Hubungan `uid` dengan banyak orang sekaligus, dari kedua sisi: Map id -> [dari uid, ke uid]. */
  async antara(uid, others) {
    if (!others.length) return new Map();
    const [teman, blokir] = await Promise.all([
      this.db.q('SELECT * FROM friends WHERE (a=$1 AND b=ANY($2)) OR (b=$1 AND a=ANY($2))', [uid, others]),
      this.db.q('SELECT uid, target FROM blocks WHERE (uid=$1 AND target=ANY($2)) OR (target=$1 AND uid=ANY($2))', [uid, others])]);
    return new Map(others.map((x) => {
      const f = teman.find((t) => t.a === x || t.b === x), diblokir = (dari, ke) => blokir.some((b) => b.uid === dari && b.target === ke);
      return [x, [diblokir(uid, x) ? 'blocked' : nilai(f, uid), diblokir(x, uid) ? 'blocked' : nilai(f, x)]];
    }));
  }
  /** Seperti `nilai`, ditambah blocked. */
  async relation(uid, other) { return (await this.antara(uid, [other])).get(other)[0]; }
  async friendIds(uid) { return (await this.all(uid)).filter((f) => f.accepted_at).map((f) => ({ id: f.id, uid: f.uid })); }
  incoming(uid) { return this.hitung('(a=$1 OR b=$1) AND asked_by<>$1 AND accepted_at IS NULL AND NOT hidden', uid); }

  async list(uid) {
    const out = { teman: [], masuk: [], keluar: [] }, jenis = { friend: 'teman', sent: 'keluar', incoming: 'masuk' };
    const [semua, blokir] = await Promise.all([this.all(uid), this.db.q('SELECT b.id, u.name, u.seat FROM blocks b JOIN users u ON u.id=b.target WHERE b.uid=$1 ORDER BY lower(u.name), b.id', [uid])]);
    for (const f of semua) out[jenis[nilai(f, uid)]]?.push({ id: f.id, uid: f.uid, name: f.name, seat: f.seat });
    return { ...out, blokir };
  }

  /** Mengembalikan hubungan barunya, dan apakah orang itu boleh tahu. */
  async ask(uid, target) {
    if (uid === target) throw salah('Itu link-mu sendiri. Kirim ke temanmu.');
    if (await this.isBlocked(uid, target)) throw salah('Kamu memblokir orang ini. Buka dulu blokirnya di halaman Teman.');
    const f = await this.between(uid, target), blocked = await this.isBlocked(target, uid);
    if (f?.accepted_at) return { rel: 'friend', tell: false };
    if (f && f.asked_by === uid) return { rel: 'sent', tell: false };
    if (f && !blocked) return this.accept(uid, f);
    if (await this.hitung('asked_by=$1 AND accepted_at IS NULL', uid) >= BATAS.terkirim) throw salah('Permintaanmu yang belum dijawab sudah banyak. Tunggu beberapa jawaban dulu.', 429);
    await this.roomFor(uid);
    // Permintaan dari orang yang diblokir tampak terkirim, tetapi tidak pernah sampai.
    const baru = await this.db.satu('INSERT INTO friends(id,a,b,asked_by,hidden,created_at) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(a,b) DO NOTHING RETURNING id', [randomId(12), ...pasang(uid, target), uid, blocked, this.now()]);
    if (!baru && !blocked) return this.ask(uid, target); // orang itu meminta di saat yang sama
    return { rel: 'sent', tell: !blocked };
  }
  async roomFor(uid, pesan = `Temanmu paling banyak ${BATAS.teman} orang. Hapus seseorang dulu.`) { if (await this.hitung('(a=$1 OR b=$1) AND accepted_at IS NOT NULL', uid) >= BATAS.teman) throw salah(pesan, 409); }
  async accept(uid, f) {
    await this.roomFor(uid); await this.roomFor(f.a === uid ? f.b : f.a, 'Daftar teman orang ini sedang penuh.');
    await this.db.q('UPDATE friends SET accepted_at=$1, hidden=FALSE WHERE id=$2', [this.now(), f.id]); return { rel: 'friend', tell: true };
  }
  hide(f) { return this.db.q('UPDATE friends SET hidden=TRUE WHERE id=$1', [f.id]); }
  del(f) { return this.db.q('DELETE FROM friends WHERE id=$1', [f.id]); }
  /** Aksi dari halaman Teman. `id` harus milik salah satu hubungan pengguna ini. */
  async act(uid, aksi, id) {
    if (typeof id !== 'string') throw salah('Permintaan itu tidak bisa dibaca.');
    if (aksi === 'buka-blokir') { if (!await this.db.satu('DELETE FROM blocks WHERE id=$1 AND uid=$2 RETURNING id', [id, uid])) throw salah('Orang itu tidak ada di daftar blokirmu.', 404); return { other: null, tell: false }; }
    const f = await this.db.satu('SELECT * FROM friends WHERE id=$1 AND (a=$2 OR b=$2)', [id, uid]), other = f && (f.a === uid ? f.b : f.a), mine = f?.asked_by === uid;
    const ada = f && { terima: !f.accepted_at && !mine && !f.hidden, tolak: !f.accepted_at && !mine && !f.hidden, batal: !f.accepted_at && mine, hapus: !!f.accepted_at, blokir: mine || !!f.accepted_at || !f.hidden }[aksi];
    if (ada !== true) throw salah('Itu sudah diproses. Muat ulang halaman untuk melihat yang terbaru.', 404);
    if (aksi === 'terima') return { other, ...await this.accept(uid, f) };
    if (aksi === 'tolak') { await this.hide(f); return { other, tell: false }; }
    if (aksi === 'blokir') return this.block(uid, other);
    await this.del(f); return { other, tell: !f.hidden };
  }
  async block(uid, other) {
    if (uid === other) throw salah('Kamu tidak bisa memblokir diri sendiri.');
    await this.db.q('INSERT INTO blocks(id,uid,target,created_at) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING', [randomId(12), uid, other, this.now()]);
    const f = await this.between(uid, other), theirs = !!f && !f.accepted_at && f.asked_by === other;
    // Permintaan mereka disembunyikan, bukan dihapus, supaya blokirnya tidak ketahuan.
    if (theirs) await this.hide(f); else if (f) await this.del(f);
    return { other, rel: 'blocked', tell: !!f && !theirs };
  }

  async code(uid) { return (await this.db.satu('SELECT friend_code AS c FROM users WHERE id=$1', [uid]))?.c || this.newCode(uid); }
  async newCode(uid) { const c = randomId(12); await this.db.q('UPDATE users SET friend_code=$1 WHERE id=$2', [c, uid]); return c; }
  async byCode(code) { return (typeof code === 'string' && /^[a-z0-9]{12}$/.test(code) && await this.db.satu('SELECT id, name, seat FROM users WHERE friend_code=$1', [code])) || null; }
}
