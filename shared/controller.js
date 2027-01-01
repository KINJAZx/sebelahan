// Menjaga satu pemutar video tetap sama dengan keadaan party.
//
// Adaptor pemutar menyediakan:
//   read() -> { ready, playing, position, duration, stalled, ad, live, ended, source }
//             `source` berganti bila elemen yang sama memuat video lain
//   play() -> Promise, pause(), seek(detik), rate(kecepatan)
//   listen(fn) -> berhenti()     fn dipanggil saat ada putar, jeda, atau geser
//   verify: jam pemutar bisa bergeser, jadi periksa hasil geseran sebelum menganggapnya ulah pengguna
//   read().passive: pemutar belum pernah berjalan, jadi diamnya bukan jeda dari pengguna
//   lagging: perintah bisa mengantre lama saat memuat, jadi jeda milik kita bisa mendarat setelah dibatalkan
//   read().unsure: posisinya belum pasti, misalnya baru digeser dan jamnya belum menyusul; tunggu dulu
//   canRate, settle (ms sampai perintah tercermin di read())
import { decide, isUserAction, LIMITS, targetPosition } from './sync.js';

// Saat baru bergabung atau selesai iklan, langsung lompat tepat; jangan menyusul pelan-pelan.
const CATCH_UP = { ...LIMITS, hard: 0.5 };

export class Controller {
  constructor({ send, serverNow, mayControl, allowUserAction = () => true, reportBuffering = true, onBlocked = () => {}, onDenied = () => {}, onState = () => {} }) {
    Object.assign(this, { send, serverNow, mayControl, allowUserAction, reportBuffering, onBlocked, onDenied, onState });
    this.adapter = null; this.playback = null; this.videoId = null;
    this.synced = false; this.blocked = false; this.owed = false; this.quietUntil = 0; this.lastSeek = 0; this.seeks = 0; this.drift = 0;
    this.stalledSince = 0; this.saidBuffering = false; this.saidAd = false; this.evalTimer = 0;
    this.pending = 0; this.pendingUntil = 0; this.official = null; // aksi sendiri yang belum dijawab server
    this.asked = null; this.echo = null; // perintah terakhir ke pemutar, dan perintah batal yang mungkin masih akan mendarat
    this.timer = setInterval(() => this.tick(), 1000);
  }

  /** `fresh` berarti keadaan party dibuat dari pemutar ini, jadi tidak perlu disamakan dulu. */
  attach(adapter, videoId, { fresh = false } = {}) {
    this.detach();
    this.adapter = adapter; this.videoId = videoId; this.synced = fresh; this.source = undefined; this.seeks = 0; this.asked = this.echo = null;
    this.stop = adapter.listen(() => this.changed());
    this.tick();
  }
  detach() {
    if (!this.adapter) return;
    clearTimeout(this.evalTimer); this.evalTimer = 0;
    this.stop?.(); this.adapter = null;
    if (this.saidBuffering) this.send({ t: 'buffering', on: false });
    if (this.saidAd) this.send({ t: 'ad', on: false });
    this.saidBuffering = this.saidAd = false; this.stalledSince = 0; this.setBlocked(false);
  }
  destroy() { this.detach(); clearInterval(this.timer); }

  /**
   * Keadaan resmi dari server. `mine`: jawaban atas aksi sendiri. `force`: masuk ulang atau aksi ditolak.
   * Perubahan dari orang lain langsung diterapkan, supaya sisa gerakan pemutar tidak dikira ulah pengguna.
   */
  setPlayback(playback, { mine = false, force = false } = {}) {
    if (!force && this.official && playback.rev < this.official.rev) return;
    this.official = playback;
    if (force) this.pending = 0; else if (mine && this.pending) this.pending--;
    // Masih ada aksi sendiri yang lebih baru di perjalanan; jawabannya yang akan berlaku.
    if (this.pending && Date.now() < this.pendingUntil) return;
    this.pending = 0;
    this.playback = playback;
    if (mine) return;
    clearTimeout(this.evalTimer); this.evalTimer = 0; this.quietUntil = 0;
    if (!this.read()) this.synced = false;
    this.owed = true; this.tick();
  }
  /** Setelah sambung ulang, server tidak mengingat laporan sebelumnya. */
  resetReports() { this.saidBuffering = this.saidAd = false; this.stalledSince = 0; }

  read() {
    const s = this.adapter?.read();
    if (!s || !s.ready) return null;
    // Video lain di elemen yang sama: posisinya bukan ulah pengguna, jadi samakan dulu.
    if (s.source !== this.source) { if (this.source !== undefined) this.synced = false; this.source = s.source; }
    return s;
  }
  setBlocked(on) { if (this.blocked !== on) { this.blocked = on; this.onBlocked(on); } }

  /** Pemutar berubah. Ditunda sebentar supaya jeda-geser-putar dari satu gerakan dihitung sekali. */
  changed() {
    clearTimeout(this.evalTimer);
    const wait = Math.max(120, this.quietUntil - Date.now());
    this.evalTimer = setTimeout(() => { this.evalTimer = 0; this.evaluate(); }, wait);
  }

  evaluate() {
    const local = this.read();
    if (!local || !this.playback || local.ad) return;
    if (local.unsure) return this.changed();
    // Perintah party yang tertunda selama posisinya belum pasti: jalankan, jangan dikira ulah pengguna.
    if (this.owed && !this.blocked) return this.apply(local);
    if (this.blocked) {
      if (!local.playing) return;
      // Pengguna menekan putar setelah browser menahan: susulkan, jangan memundurkan semua orang.
      this.setBlocked(false); this.synced = false;
      return this.apply(local);
    }
    if (!this.synced || local.ended) return this.apply(local);
    // Pemutar yang belum pernah berjalan tidak mungkin dijeda orang.
    if (local.passive && !local.playing) return this.apply(local);
    const now = this.serverNow();
    if (this.missed(local)) return this.apply(local);
    // Jeda atau putar milik kita yang mendarat setelah dibatalkan: luruskan lagi, jangan disiarkan. Berlaku sekali.
    const late = this.echo; if (late && Date.now() >= late.until) this.echo = null;
    else if (late && local.playing === late.playing) { this.echo = null; return this.apply(local); }
    if (!isUserAction({ playback: this.playback, now, local, drift: this.drift })) return;
    // Tersendat/buffering saat status putar sama bukan aksi geser pengguna.
    if (local.stalled && local.playing === this.playback.playing) return;
    // Hanya siarkan bila benar-benar ada interaksi pengguna pada pemutar (bukan ketikan/klik sidebar atau glitch pemutar).
    if (!this.allowUserAction(local)) return this.apply(local);
    if (!this.mayControl()) { this.onDenied(); return this.apply(local); }
    // Anggap berlaku sekarang juga supaya pemutar tidak ditarik balik sambil menunggu server.
    this.playback = { ...this.playback, playing: local.playing, position: local.position, at: now, hold: false };
    this.drift = 0; this.pending++; this.pendingUntil = Date.now() + 3000;
    this.send({ t: 'play', playing: local.playing, position: local.position, at: now, videoId: this.videoId });
    this.onState(local, 0);
  }

  /** Geseran dari kita belum mendarat di tempat yang benar (pemutar dengan waktu bergeser): ulangi, jangan disiarkan. */
  missed(local) {
    if (!this.seeks || !this.adapter.verify || Date.now() - this.lastSeek > this.adapter.settle + 1500) { this.seeks = 0; return false; }
    const off = !local.live && Math.abs(local.position - targetPosition(this.playback, this.serverNow())) > LIMITS.hard;
    if (off && this.seeks < 4) return true;
    this.seeks = 0; return false;
  }

  tick() {
    if (this.pending && Date.now() >= this.pendingUntil) { this.pending = 0; this.playback = this.official; }
    const local = this.read();
    if (!local) return;
    this.report(local);
    if (!this.playback || local.ad || this.evalTimer) return;
    if (local.unsure) { if (this.owed) this.changed(); return; }
    this.apply(local);
  }

  apply(local) {
    const nowMs = Date.now();
    if (nowMs < this.quietUntil) return;
    this.owed = false;
    // Yang sedang tersendat tetap mencoba memutar supaya datanya termuat.
    const playback = this.playback.hold && this.saidBuffering ? { ...this.playback, hold: false, playing: true, at: this.serverNow() } : this.playback;
    const limits = this.synced ? (this.adapter.driftHard ? { ...LIMITS, hard: this.adapter.driftHard } : LIMITS) : CATCH_UP;
    const d = decide({ playback, now: this.serverNow(), local, canRate: this.adapter.canRate, limits });
    const again = this.missed(local);
    let acted = false; this.drift = d.drift;
    if (d.seek !== null && !(local.stalled && playback.playing)) {
      const small = Math.abs(d.drift) < 5;
      if (!this.synced || again || !small || nowMs - this.lastSeek > 5000 || !playback.playing) { this.adapter.seek(d.seek); this.lastSeek = nowMs; this.seeks++; this.drift = 0; acted = true; }
    }
    // Pemutar kelihatan sudah benar, padahal perintah kita yang berlawanan belum mendarat: tegaskan lagi.
    const want = playback.playing && !playback.hold, asked = this.asked;
    if (asked && local.playing === asked.playing) this.asked = null;
    else if (this.adapter.lagging && d.play === null && asked && asked.playing !== want && !local.ended && nowMs - asked.at < this.adapter.settle + 1500) {
      this.echo = { playing: asked.playing, until: nowMs + this.adapter.settle + 1500 }; d.play = want;
    }
    if (d.play === true && !this.blocked) { acted = true; this.start(); }
    if (d.play === false) { acted = true; this.asked = { playing: false, at: nowMs }; this.adapter.pause(); }
    if (this.adapter.canRate) this.adapter.rate(d.rate);
    if (acted) this.quietUntil = nowMs + this.adapter.settle;
    this.synced = true;
    this.onState(local, d.drift);
  }

  start() {
    const adapter = this.adapter; this.asked = { playing: true, at: Date.now() };
    Promise.resolve(adapter.play()).catch((err) => {
      if (adapter === this.adapter && err?.name === 'NotAllowedError') { this.asked = null; this.setBlocked(true); }
    });
  }
  /** Dipanggil dari klik pengguna. */
  unblock() {
    if (!this.adapter) return;
    // Posisi sebelum klik sudah basi: susulkan ke party, jangan kirim posisinya.
    this.setBlocked(false); this.synced = false; this.quietUntil = 0; this.start();
  }

  report(local) {
    if (!this.reportBuffering) return;
    if (local.ad !== this.saidAd) {
      this.saidAd = local.ad;
      this.send({ t: 'ad', on: local.ad });
      if (!local.ad) this.synced = false;
    }
    const stuck = local.stalled && !local.ad && !local.ended && !this.blocked && !!this.playback?.playing;
    if (!stuck) this.stalledSince = 0;
    else if (!this.stalledSince) {
      this.stalledSince = Date.now();
      setTimeout(() => { const s = this.read(); if (s) this.report(s); }, LIMITS.bufferDelay + 20);
    }
    const on = stuck && Date.now() - this.stalledSince >= LIMITS.bufferDelay;
    // Berhenti melapor begitu data cukup; mulai melapor hanya bila tersendat cukup lama.
    if (on !== this.saidBuffering && (on || !stuck)) { this.saidBuffering = on; this.send({ t: 'buffering', on }); }
  }
}
