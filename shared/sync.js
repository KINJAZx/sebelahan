// Matematika sinkronisasi. Semua fungsi murni; waktu dalam milidetik, posisi dalam detik.

export const LIMITS = {
  soft: 0.35,          // selisih yang mulai dikoreksi halus
  hard: 1.25,          // selisih yang langsung dilompati
  report: 1,           // pergeseran lokal yang dianggap aksi pengguna
  rate: 0.05,          // perubahan kecepatan saat koreksi halus
  bufferDelay: 800,    // lama menunggu sebelum melapor buffering
};

/** Posisi yang seharusnya, pada waktu `now` di jam yang sama dengan `playback.at`. `at` di masa depan berarti masih hitung mundur. */
export function targetPosition(playback, now) {
  const running = playback.playing && !playback.hold;
  return Math.max(0, playback.position + (running ? Math.max(0, now - playback.at) / 1000 : 0));
}

/** Koreksi yang diperlukan pemutar lokal. */
export function decide({ playback, now, local, canRate = false, limits = LIMITS }) {
  // Siaran langsung tidak punya posisi yang sama antarpenonton; cukup samakan putar dan jeda.
  const target = local.live ? local.position : targetPosition(playback, now);
  const shouldPlay = playback.playing && !playback.hold;
  const drift = local.position - target; // positif: lokal terlalu cepat
  const size = Math.abs(drift);
  const ended = !local.live && local.duration > 0 && target >= local.duration - 0.25;
  const out = { target, drift, play: null, seek: null, rate: 1 };

  if (ended) {
    if (local.playing && local.duration - local.position > limits.hard) out.seek = local.duration - 0.1;
    return out;
  }
  if (shouldPlay !== local.playing) out.play = shouldPlay;
  if (size > (shouldPlay ? limits.hard : limits.soft)) out.seek = target;
  else if (shouldPlay && canRate && size > limits.soft) out.rate = drift > 0 ? 1 - limits.rate : 1 + limits.rate;
  return out;
}

/**
 * Apakah keadaan lokal menyimpang karena ulah pengguna?
 * `drift` adalah selisih yang terakhir diketahui: hanya lompatan dari selisih itu yang dihitung sebagai geseran.
 */
export function isUserAction({ playback, now, local, drift = 0, limits = LIMITS }) {
  if (playback.hold) return false;
  if (local.playing !== playback.playing) return true;
  if (local.live) return false;
  return Math.abs(local.position - targetPosition(playback, now) - drift) > limits.report;
}

/** Memperkirakan selisih jam lokal dan server dari sampel ping dengan RTT terkecil. */
export class ClockSync {
  constructor(size = 8) { this.size = size; this.samples = []; }
  add(sentAt, receivedAt, serverTime) {
    const rtt = receivedAt - sentAt;
    if (!(rtt >= 0) || !Number.isFinite(serverTime)) return this.offset;
    this.samples.push({ rtt, offset: receivedAt - rtt / 2 - serverTime });
    if (this.samples.length > this.size) this.samples.shift();
    return this.offset;
  }
  get best() { return this.samples.reduce((a, b) => (!a || b.rtt <= a.rtt ? b : a), null); }
  get ready() { return this.samples.length > 0; }
  /** lokal − server */
  get offset() { return this.best ? this.best.offset : 0; }
  get rtt() { return this.best ? this.best.rtt : 0; }
  toServer(local) { return local - this.offset; }
  toLocal(server) { return server + this.offset; }
}

export function formatTime(sec) {
  const s = Math.max(0, Math.floor(Number.isFinite(sec) ? sec : 0));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`;
}
