// Pertemanan dan blokir. Klien hanya mengenal id hubungan, tidak pernah id akun atau email orang lain.
import { AccountError } from './accounts.js';
import { randomId } from './rooms.js';

export const BATAS = { teman: 200, terkirim: 50 };
const pasang = (x, y) => (x < y ? [x, y] : [y, x]);
const salah = (pesan, status = 400) => new AccountError(null, pesan, status);

export class Friends {
  constructor(db, { now = Date.now } = {}) {
    this.now = now;
    // `hidden`: permintaan yang ditolak atau datang dari orang yang diblokir. Penerimanya tidak melihatnya, pengirimnya tidak diberi tahu.
    db.exec(`CREATE TABLE IF NOT EXISTS friends(id TEXT PRIMARY KEY, a TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, b TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        asked_by TEXT NOT NULL, hidden INTEGER NOT NULL DEFAULT 0, accepted_at INTEGER, created_at INTEGER NOT NULL, UNIQUE(a,b), CHECK(a < b)) STRICT;
      CREATE INDEX IF NOT EXISTS friends_b ON friends(b);
      CREATE TABLE IF NOT EXISTS blocks(id TEXT NOT NULL UNIQUE, uid TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, target TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at INTEGER NOT NULL, PRIMARY KEY(uid,target)) STRICT;
      CREATE INDEX IF NOT EXISTS blocks_target ON blocks(target);`);
    if (!db.prepare('PRAGMA table_info(users)').all().some((c) => c.name === 'friend_code')) db.exec('ALTER TABLE users ADD COLUMN friend_code TEXT');
    db.exec('CREATE UNIQUE INDEX IF NOT EXISTS users_friend_code ON users(friend_code) WHERE friend_code IS NOT NULL');
    const q = (sql) => db.prepare(sql), orang = "CASE WHEN f.a=?1 THEN f.b ELSE f.a END";
    this.q = {
      pair: q('SELECT * FROM friends WHERE a=? AND b=?'), byId: q('SELECT * FROM friends WHERE id=?1 AND (a=?2 OR b=?2)'),
      add: q('INSERT INTO friends(id,a,b,asked_by,hidden,created_at) VALUES(?,?,?,?,?,?)'), accept: q('UPDATE friends SET accepted_at=?, hidden=0 WHERE id=?'), hide: q('UPDATE friends SET hidden=1 WHERE id=?'), del: q('DELETE FROM friends WHERE id=?'),
      all: q(`SELECT f.*, u.id AS uid, u.name, u.seat FROM friends f JOIN users u ON u.id=${orang} WHERE f.a=?1 OR f.b=?1 ORDER BY u.name COLLATE NOCASE`),
      friends: q('SELECT COUNT(*) AS n FROM friends WHERE (a=?1 OR b=?1) AND accepted_at IS NOT NULL'), asked: q('SELECT COUNT(*) AS n FROM friends WHERE asked_by=?1 AND accepted_at IS NULL'),
      incoming: q('SELECT COUNT(*) AS n FROM friends WHERE (a=?1 OR b=?1) AND asked_by<>?1 AND accepted_at IS NULL AND hidden=0'),
      blocked: q('SELECT id FROM blocks WHERE uid=? AND target=?'), block: q('INSERT OR IGNORE INTO blocks(id,uid,target,created_at) VALUES(?,?,?,?)'), unblock: q('DELETE FROM blocks WHERE id=? AND uid=?'),
      blocks: q('SELECT b.id, u.name, u.seat FROM blocks b JOIN users u ON u.id=b.target WHERE b.uid=? ORDER BY u.name COLLATE NOCASE'),
      code: q('SELECT friend_code AS c FROM users WHERE id=?'), setCode: q('UPDATE users SET friend_code=? WHERE id=?'), byCode: q('SELECT id, name, seat FROM users WHERE friend_code=?'),
    };
  }
  isBlocked(uid, target) { return !!this.q.blocked.get(uid, target); }
  between(x, y) { return this.q.pair.get(...pasang(x, y)); }
  /** Hubungan dari sisi `uid`: none, sent, incoming, friend, atau blocked. */
  relation(uid, other) {
    if (this.isBlocked(uid, other)) return 'blocked';
    const f = this.between(uid, other); if (!f) return 'none';
    if (f.accepted_at) return 'friend';
    return f.asked_by === uid ? 'sent' : f.hidden ? 'none' : 'incoming';
  }
  friendIds(uid) { return this.q.all.all(uid).filter((f) => f.accepted_at).map((f) => ({ id: f.id, uid: f.uid })); }
  incoming(uid) { return this.q.incoming.get(uid).n; }

  list(uid) {
    const out = { teman: [], masuk: [], keluar: [] };
    for (const f of this.q.all.all(uid)) {
      const jenis = f.accepted_at ? 'teman' : f.asked_by === uid ? 'keluar' : f.hidden ? null : 'masuk';
      if (jenis) out[jenis].push({ id: f.id, uid: f.uid, name: f.name, seat: f.seat });
    }
    return { ...out, blokir: this.q.blocks.all(uid).map((b) => ({ ...b })) };
  }

  /** Mengembalikan hubungan barunya, dan apakah orang itu boleh tahu. */
  ask(uid, target) {
    if (uid === target) throw salah('Itu link-mu sendiri. Kirim ke temanmu.');
    if (this.isBlocked(uid, target)) throw salah('Kamu memblokir orang ini. Buka dulu blokirnya di halaman Teman.');
    const f = this.between(uid, target), blocked = this.isBlocked(target, uid);
    if (f?.accepted_at) return { rel: 'friend', tell: false };
    if (f && f.asked_by === uid) return { rel: 'sent', tell: false };
    if (f && !blocked) return this.accept(uid, f);
    if (this.q.asked.get(uid).n >= BATAS.terkirim) throw salah('Permintaanmu yang belum dijawab sudah banyak. Tunggu beberapa jawaban dulu.', 429);
    this.roomFor(uid);
    // Permintaan dari orang yang diblokir tampak terkirim, tetapi tidak pernah sampai.
    this.q.add.run(randomId(12), ...pasang(uid, target), uid, blocked ? 1 : 0, this.now());
    return { rel: 'sent', tell: !blocked };
  }
  roomFor(uid, pesan = `Temanmu paling banyak ${BATAS.teman} orang. Hapus seseorang dulu.`) { if (this.q.friends.get(uid).n >= BATAS.teman) throw salah(pesan, 409); }
  accept(uid, f) {
    this.roomFor(uid); this.roomFor(f.a === uid ? f.b : f.a, 'Daftar teman orang ini sedang penuh.');
    this.q.accept.run(this.now(), f.id); return { rel: 'friend', tell: true };
  }
  /** Aksi dari halaman Friends. `id` harus milik salah satu hubungan pengguna ini. */
  act(uid, aksi, id) {
    if (typeof id !== 'string') throw salah('Permintaan itu tidak bisa dibaca.');
    if (aksi === 'buka-blokir') { if (!this.q.unblock.run(id, uid).changes) throw salah('Orang itu tidak ada di daftar blokirmu.', 404); return { other: null, tell: false }; }
    const f = this.q.byId.get(id, uid), other = f && (f.a === uid ? f.b : f.a), mine = f?.asked_by === uid;
    const ada = f && { terima: !f.accepted_at && !mine && !f.hidden, tolak: !f.accepted_at && !mine && !f.hidden, batal: !f.accepted_at && mine, hapus: !!f.accepted_at, blokir: mine || !!f.accepted_at || !f.hidden }[aksi];
    if (ada !== true) throw salah('Itu sudah diproses. Muat ulang halaman untuk melihat yang terbaru.', 404);
    if (aksi === 'terima') return { other, ...this.accept(uid, f) };
    if (aksi === 'tolak') { this.q.hide.run(f.id); return { other, tell: false }; }
    if (aksi === 'blokir') return this.block(uid, other);
    this.q.del.run(f.id); return { other, tell: !f.hidden };
  }
  block(uid, other) {
    if (uid === other) throw salah('Kamu tidak bisa memblokir diri sendiri.');
    this.q.block.run(randomId(12), uid, other, this.now());
    const f = this.between(uid, other), theirs = !!f && !f.accepted_at && f.asked_by === other;
    // Permintaan mereka disembunyikan, bukan dihapus, supaya blokirnya tidak ketahuan.
    if (theirs) this.q.hide.run(f.id); else if (f) this.q.del.run(f.id);
    return { other, rel: 'blocked', tell: !!f && !theirs };
  }

  code(uid) { return this.q.code.get(uid)?.c || this.newCode(uid); }
  newCode(uid) { const c = randomId(12); this.q.setCode.run(c, uid); return c; }
  byCode(code) { return (typeof code === 'string' && /^[a-z0-9]{12}$/.test(code) && this.q.byCode.get(code)) || null; }
}
