// Kamera dan mikrofon antarpeserta via WebRTC mesh (kompatibel Safari WebKit, Chrome, Edge, Firefox).
// Memakai perfect negotiation dengan createOffer/createAnswer eksplisit, pembaruan konfigurasi TURN langsung,
// negosiasi ter-debounce (bebas tabrakan offer), pemulihan ICE dua arah (termasuk poke untuk penerima pasif),
// serta pembacaan level suara jarak jauh via RTCRtpReceiver/getStats tanpa membisukan <audio> Safari.

const AUDIO = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };
const VIDEO = { width: { ideal: 320 }, height: { ideal: 240 }, frameRate: { ideal: 24 } };
const DEFAULT_ICE = [{ urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302'] }];

const hasTurn = (list) => Array.isArray(list) && list.some((x) => {
  const urls = Array.isArray(x?.urls) ? x.urls : [x?.urls];
  return urls.some((u) => typeof u === 'string' && /^turns?:/i.test(u));
});

/** Pakai ulang transceiver kosong bertipe sama (mis. recvonly dari teman) agar selalu maks. 1 jalur video & 1 jalur audio per peer. */
async function attachLocalTrack(pc, track, stream) {
  if (pc.signalingState === 'closed' || pc.getSenders().some((s) => s.track === track)) return false;
  const reusable = pc.getTransceivers().find((tr) => !tr.stopped && tr.receiver?.track?.kind === track.kind && !tr.sender?.track);
  if (reusable) {
    try { await reusable.sender.replaceTrack(track); } catch { /* lanjutkan */ }
    if (pc.signalingState === 'closed' || reusable.stopped) return false;
    reusable.direction = 'sendrecv';
    return true;
  }
  pc.addTrack(track, stream);
  return true;
}

export class Mesh extends EventTarget {
  constructor({ send, iceServers }) {
    super();
    this.send = send;
    this.iceServers = iceServers?.length ? iceServers : DEFAULT_ICE;
    this.me = null;
    this.session = '';
    this.online = new Map();
    this.remoteMedia = new Map();
    this.pokeTimers = new Map();
    this.peers = new Map();
    this.local = new MediaStream();
  }
  setIceServers(list) {
    if (!Array.isArray(list) || !list.length) return;
    const upgraded = !hasTurn(this.iceServers) && hasTurn(list);
    this.iceServers = list;
    for (const p of this.peers.values()) {
      if (p.pc.signalingState === 'closed') continue;
      try { p.pc.setConfiguration({ iceServers: this.iceServers, bundlePolicy: 'max-bundle', iceCandidatePoolSize: 2 }); } catch { /* Safari lama mengabaikan setConfiguration */ }
      const st = p.pc.iceConnectionState;
      if (upgraded && st !== 'connected' && st !== 'completed') {
        if (this.cam || this.mic) p.scheduleNegotiate(true);
        else p.poke();
      }
    }
  }
  streamOf(id) { return this.peers.get(id)?.stream || null; }
  emit(type, detail) { this.dispatchEvent(new CustomEvent(type, { detail })); }
  get cam() { return this.local.getVideoTracks().length > 0; }
  get mic() { return this.local.getAudioTracks().length > 0; }

  /** Dipanggil setiap masuk atau masuk ulang ke ruang. */
  reset(me, members) {
    for (const id of [...this.peers.keys()]) this.drop(id);
    for (const t of this.pokeTimers.values()) clearTimeout(t);
    this.pokeTimers.clear();
    this.remoteMedia.clear();
    this.me = me;
    this.session = members.find((m) => m.id === me)?.session || '';
    this.online.clear();
    for (const m of members) this.setMember(m);
  }
  setMember({ id, online, session, cam = false, mic = false }) {
    if (id === this.me) return;
    const changed = this.online.get(id) !== session || !online;
    if (changed) this.drop(id);
    if (!online) {
      this.online.delete(id);
      this.remoteMedia.delete(id);
      clearTimeout(this.pokeTimers.get(id));
      this.pokeTimers.delete(id);
      return;
    }
    this.remoteMedia.set(id, { cam: !!cam, mic: !!mic });
    const isNew = this.online.get(id) !== session;
    if (isNew) {
      this.online.set(id, session);
      if (this.cam || this.mic) this.peer(id);
    }
    this.ensureReceiving(id);
  }
  /** Bila teman menyalakan kamera/mic namun stream belum mendarat dalam 3,5 dtk, kirim poke agar teman mengirim ulang offer. */
  ensureReceiving(id) {
    clearTimeout(this.pokeTimers.get(id));
    this.pokeTimers.delete(id);
    const want = this.remoteMedia.get(id);
    if (!want || (!want.cam && !want.mic) || !this.online.has(id)) return;
    const needsTrack = () => {
      const p = this.peers.get(id);
      if (!p) return true;
      const hasV = !want.cam || p.stream.getVideoTracks().some((t) => t.readyState !== 'ended' && !t.muted);
      const hasA = !want.mic || p.stream.getAudioTracks().some((t) => t.readyState !== 'ended' && !t.muted);
      const st = p.pc.iceConnectionState;
      return !(hasV && hasA && (st === 'connected' || st === 'completed'));
    };
    if (!needsTrack()) return;
    this.pokeTimers.set(id, setTimeout(() => {
      this.pokeTimers.delete(id);
      if (this.dead || !this.online.has(id) || !needsTrack()) return;
      const pair = this.pair(id);
      if (pair) this.send({ t: 'signal', to: id, data: { pair, poke: true } });
    }, 3500));
  }
  pair(id) { return [this.session, this.online.get(id)].sort().join('.'); }

  async toggle(kind, on) {
    const want = kind === 'cam' ? { video: VIDEO } : { audio: AUDIO };
    const tracks = () => (kind === 'cam' ? this.local.getVideoTracks() : this.local.getAudioTracks());
    if (on) {
      if (tracks().length) return;
      if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error('insecure'), { name: 'SecurityError' });
      let stream;
      try {
        stream = await navigator.mediaDevices.getUserMedia(want);
      } catch (err) {
        if (err?.name === 'OverconstrainedError' || err?.name === 'NotFoundError' || err?.name === 'TypeError') {
          stream = await navigator.mediaDevices.getUserMedia(kind === 'cam' ? { video: true } : { audio: true });
        } else {
          throw err;
        }
      }
      const [track] = stream.getTracks();
      if (tracks().length || this.dead) { track.stop(); return; }
      track.onended = () => { this.unpublish(track); this.emit('local'); };
      this.local.addTrack(track);
      // Kabari status cam/mic ke server DULU sebelum offer WebRTC agar penerima sudah siap menampilkan video saat ontrack mendarat.
      this.emit('local');
      for (const id of this.online.keys()) this.peer(id);
      for (const p of [...this.peers.values()]) {
        if (await attachLocalTrack(p.pc, track, this.local)) p.scheduleNegotiate(false);
      }
    } else {
      for (const t of tracks()) { t.onended = null; t.stop(); await this.unpublish(t); }
      this.emit('local');
    }
  }
  async unpublish(track) {
    this.local.removeTrack(track);
    for (const p of [...this.peers.values()]) {
      if (p.pc.signalingState === 'closed') continue;
      let removed = false;
      for (const s of p.pc.getSenders()) {
        if (s.track === track) {
          const tr = p.pc.getTransceivers().find((x) => x.sender === s);
          if (tr && !tr.stopped) {
            try { await s.replaceTrack(null); } catch { /* abaikan */ }
            if (p.pc.signalingState !== 'closed' && !tr.stopped) {
              tr.direction = tr.currentDirection === 'sendrecv' || tr.direction === 'sendrecv' ? 'recvonly' : 'inactive';
            }
          } else {
            p.pc.removeTrack(s);
          }
          removed = true;
        }
      }
      if (removed) p.scheduleNegotiate(false);
    }
  }

  peer(id, { deferTracks = false } = {}) {
    let p = this.peers.get(id);
    if (p) return p;
    const pc = new RTCPeerConnection({ iceServers: this.iceServers, bundlePolicy: 'max-bundle', iceCandidatePoolSize: 2 });
    p = {
      id, pc, pair: this.pair(id), polite: this.me < id,
      making: false, processing: false, needNeg: false, needIceRestart: false, ignore: false,
      stream: new MediaStream(), tracks: new Set(), hooked: new WeakSet(),
      queue: Promise.resolve(), waiting: [], retryTimer: 0, checkTimer: 0, negTimer: 0, restarts: 0, lastPoke: 0,
    };
    this.peers.set(id, p);
    const alive = () => this.peers.get(id) === p;
    const post = (data) => alive() && this.send({ t: 'signal', to: id, data: { ...data, pair: p.pair } });
    p.post = post;
    p.poke = () => {
      const t = Date.now();
      if (!alive() || t - p.lastPoke < 2500) return;
      p.lastPoke = t;
      post({ poke: true });
    };

    const armWatchdog = () => {
      clearTimeout(p.checkTimer);
      p.checkTimer = setTimeout(() => {
        if (!alive()) return;
        const st = pc.iceConnectionState;
        if (st !== 'connected' && st !== 'completed') tryRestart();
      }, 6500);
    };
    p.armWatchdog = armWatchdog;

    const scheduleNegotiate = (iceRestart = false) => {
      if (!alive() || pc.signalingState === 'closed') return;
      if (iceRestart) p.needIceRestart = true;
      p.needNeg = true;
      clearTimeout(p.negTimer);
      // Gabungkan addTrack + onnegotiationneeded menjadi 1 offer bersih (mencegah triple-offer dan glare di Safari/Chrome).
      p.negTimer = setTimeout(() => {
        p.negTimer = 0;
        if (alive() && !p.making && !p.processing && pc.signalingState === 'stable' && (p.needNeg || p.needIceRestart)) {
          negotiate(false);
        }
      }, 25);
    };
    p.scheduleNegotiate = scheduleNegotiate;

    const negotiate = async (iceRestart = false) => {
      if (!alive() || pc.signalingState === 'closed') return;
      if (iceRestart) p.needIceRestart = true;
      if (p.making || p.processing || pc.signalingState !== 'stable') { p.needNeg = true; return; }
      const restart = p.needIceRestart;
      p.needNeg = false;
      p.needIceRestart = false;
      try {
        p.making = true;
        // Memakai createOffer eksplisit supaya Safari WebKit selalu konsisten termasuk saat iceRestart.
        const opts = restart ? { iceRestart: true, offerToReceiveAudio: true, offerToReceiveVideo: true } : undefined;
        const offer = await pc.createOffer(opts);
        if (!alive() || p.processing || pc.signalingState !== 'stable') { p.needNeg = true; return; }
        await pc.setLocalDescription(offer);
        const desc = pc.localDescription?.toJSON ? pc.localDescription.toJSON() : { type: offer.type, sdp: offer.sdp };
        post({ description: desc });
        armWatchdog();
      } catch (err) {
        if (alive() && pc.signalingState === 'stable') console.warn('[party] negosiasi', err.name);
        else if (alive()) p.needNeg = true;
      } finally {
        p.making = false;
        if ((p.needNeg || p.needIceRestart) && alive() && !p.processing && pc.signalingState === 'stable') scheduleNegotiate(false);
      }
    };
    p.negotiate = negotiate;
    pc.onnegotiationneeded = () => scheduleNegotiate(false);

    pc.onicecandidate = ({ candidate }) => {
      if (!candidate || !candidate.candidate) return;
      post({ candidate: candidate.toJSON ? candidate.toJSON() : candidate });
    };

    const hookTrack = (track) => {
      if (!track || p.hooked.has(track)) return;
      p.hooked.add(track);
      track.addEventListener('unmute', () => sync(true));
      track.addEventListener('mute', () => sync(true));
      track.addEventListener('ended', () => { p.tracks.delete(track); sync(true); });
    };

    // Memilih tepat 1 track terbaik per jenis (video & audio) dengan memprioritaskan track aktif (tidak muted) dan transceiver terbaru,
    // sehingga track lama yang sempat mati tidak pernah menutupi video/suara baru di Safari maupun Chrome.
    const sync = (force = false) => {
      if (!alive() || pc.signalingState === 'closed') return;
      const stopped = new Set();
      const candidates = [];
      for (const tr of pc.getTransceivers()) {
        const track = tr.receiver?.track;
        if (!track) continue;
        hookTrack(track);
        const dir = tr.currentDirection;
        if (dir === 'inactive' || dir === 'sendonly') { stopped.add(track); p.tracks.delete(track); continue; }
        if ((dir && /recv/.test(dir)) || p.tracks.has(track)) {
          if (track.readyState !== 'ended') candidates.push(track);
        }
      }
      for (const track of [...p.tracks]) {
        if (track.readyState === 'ended' || stopped.has(track)) p.tracks.delete(track);
        else if (!candidates.includes(track)) { hookTrack(track); candidates.push(track); }
      }
      const want = [];
      for (const kind of ['video', 'audio']) {
        const ofKind = candidates.filter((t) => t.kind === kind);
        if (!ofKind.length) continue;
        const liveUnmuted = ofKind.filter((t) => !t.muted);
        const best = (liveUnmuted.length ? liveUnmuted : ofKind).at(-1);
        if (best) want.push(best);
      }
      const have = p.stream.getTracks();
      const same = want.length === have.length && want.every((t) => have.includes(t));
      if (!same) {
        for (const t of have) if (!want.includes(t)) p.stream.removeTrack(t);
        for (const t of want) if (!have.includes(t)) p.stream.addTrack(t);
      }
      if (!same || force) this.emit('stream', { id, stream: p.stream });
    };
    p.sync = sync;

    const tryRestart = () => {
      if (!alive() || p.restarts >= 4) return;
      p.restarts++;
      if (p.restarts === 3) {
        if (this.cam || this.mic) {
          // Setelah 2x iceRestart tetap buntu, bangun ulang RTCPeerConnection secara bersih dengan TURN terbaru.
          const fresh = this.renew(p, { deferTracks: false });
          fresh.restarts = 3;
          fresh.scheduleNegotiate(false);
        } else {
          p.poke();
        }
        return;
      }
      if (this.cam || this.mic || pc.getTransceivers().length) {
        if (typeof pc.restartIce === 'function') pc.restartIce();
        scheduleNegotiate(true);
      } else {
        p.poke();
      }
    };

    pc.ontrack = (ev) => {
      if (ev.track) {
        p.tracks.add(ev.track);
        hookTrack(ev.track);
      }
      sync(true);
    };
    pc.onsignalingstatechange = () => {
      if (!alive()) return;
      if (pc.signalingState === 'stable') {
        sync(true);
        if ((p.needNeg || p.needIceRestart) && !p.making) scheduleNegotiate(false);
      }
    };
    pc.oniceconnectionstatechange = () => {
      if (!alive()) return;
      clearTimeout(p.retryTimer);
      const st = pc.iceConnectionState;
      if (st === 'connected' || st === 'completed') {
        clearTimeout(p.checkTimer);
        clearTimeout(this.pokeTimers.get(id));
        this.pokeTimers.delete(id);
        p.restarts = 0;
        sync(true);
        this.emit('peer', { id, state: 'connected' });
      } else if (st === 'disconnected') {
        p.retryTimer = setTimeout(() => { if (alive() && pc.iceConnectionState === 'disconnected') tryRestart(); }, 3000);
      } else if (st === 'failed') {
        tryRestart();
        this.emit('peer', { id, state: 'failed' });
      }
    };
    pc.onconnectionstatechange = () => {
      if (!alive()) return;
      if (pc.connectionState === 'connected') {
        clearTimeout(p.checkTimer);
        p.restarts = 0;
        sync(true);
        this.emit('peer', { id, state: 'connected' });
      } else if (pc.connectionState === 'failed') tryRestart();
      else this.emit('peer', { id, state: pc.connectionState });
    };

    if (!deferTracks) {
      for (const t of this.local.getTracks()) pc.addTrack(t, this.local);
    }
    return p;
  }

  drop(id) {
    const p = this.peers.get(id);
    if (!p) return;
    clearTimeout(p.retryTimer);
    clearTimeout(p.checkTimer);
    clearTimeout(p.negTimer);
    this.peers.delete(id);
    p.pc.close();
    this.emit('stream', { id, stream: null });
  }

  signal(from, data) {
    if (!this.online.has(from) || data.pair !== this.pair(from)) return;
    if (data.poke) {
      if (this.cam || this.mic) {
        const p = this.peer(from);
        p.scheduleNegotiate(true);
      }
      return;
    }
    const p = this.peer(from, { deferTracks: data.description?.type === 'offer' && !this.peers.has(from) });
    p.queue = p.queue
      .then(() => { const now = this.peers.get(from); return now?.pair === data.pair ? this.process(now, data) : null; })
      .catch((err) => { if (this.peers.get(from)?.pair === data.pair) console.warn('[party] sinyal', err.name); });
  }

  /** Mengganti sambungan yang bertabrakan tanpa memicu onnegotiationneeded sebelum setRemoteDescription selesai. */
  renew(p, { deferTracks = true } = {}) {
    clearTimeout(p.retryTimer);
    clearTimeout(p.checkTimer);
    clearTimeout(p.negTimer);
    this.peers.delete(p.id);
    p.pc.close();
    const fresh = this.peer(p.id, { deferTracks });
    fresh.queue = p.queue;
    return fresh;
  }

  async process(p, { description, candidate }) {
    let { pc } = p;
    if (pc.signalingState === 'closed') return;
    if (description) {
      p.processing = true;
      try {
        const clash = description.type === 'offer' && (p.making || pc.signalingState !== 'stable');
        p.ignore = !p.polite && clash;
        if (p.ignore) return;
        if (clash) {
          if (!pc.currentRemoteDescription) {
            p.processing = false;
            p = this.renew(p, { deferTracks: true });
            p.processing = true;
            ({ pc } = p);
          } else {
            await pc.setLocalDescription({ type: 'rollback' }).catch(() => {});
          }
        }
        await pc.setRemoteDescription(new RTCSessionDescription(description));
        // Tambahkan track lokal setelah remote offer terpasang (tunggu replaceTrack selesai) agar bebas tabrakan & duplikasi m-line di Safari/Chrome.
        if (description.type === 'offer') {
          let addedNew = false;
          for (const t of this.local.getTracks()) {
            const hadTransceiver = pc.getTransceivers().some((tr) => !tr.stopped && tr.receiver?.track?.kind === t.kind && !tr.sender?.track);
            if (await attachLocalTrack(pc, t, this.local) && !hadTransceiver) addedNew = true;
          }
          if (pc.signalingState !== 'have-remote-offer') return;
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          const desc = pc.localDescription?.toJSON ? pc.localDescription.toJSON() : { type: answer.type, sdp: answer.sdp };
          p.post({ description: desc });
          p.armWatchdog?.();
          if (addedNew) p.needNeg = true;
        }
        for (const c of p.waiting.splice(0)) await pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
        p.sync?.(true);
      } finally {
        p.processing = false;
        if ((p.needNeg || p.needIceRestart) && this.peers.get(p.id) === p && p.pc.signalingState === 'stable') p.scheduleNegotiate(false);
      }
    } else if (candidate) {
      if (!pc.remoteDescription) { p.waiting.push(candidate); return; }
      try { await pc.addIceCandidate(new RTCIceCandidate(candidate)); } catch (err) { if (!p.ignore) throw err; }
    }
  }

  /** Membaca level suara teman langsung dari WebRTC (aman di Safari, tidak pernah membisukan <audio>). */
  async getRemoteAudioLevel(id) {
    const p = this.peers.get(id);
    if (!p || p.pc.signalingState === 'closed') return 0;
    let level = 0;
    try {
      for (const r of p.pc.getReceivers()) {
        if (r.track?.kind !== 'audio' || r.track.readyState === 'ended') continue;
        const srcs = r.getSynchronizationSources?.() || [];
        for (const s of srcs) if (typeof s.audioLevel === 'number' && s.audioLevel > level) level = s.audioLevel;
      }
      if (level > 0) return level;
      const stats = await p.pc.getStats();
      stats.forEach((rep) => {
        if (rep.type === 'inbound-rtp' && rep.kind === 'audio' && typeof rep.audioLevel === 'number' && rep.audioLevel > level) {
          level = rep.audioLevel;
        }
      });
    } catch { /* abaikan */ }
    return level;
  }

  close() {
    this.dead = true;
    for (const t of this.pokeTimers.values()) clearTimeout(t);
    this.pokeTimers.clear();
    for (const t of this.local.getTracks()) { t.onended = null; t.stop(); this.local.removeTrack(t); }
    for (const id of [...this.peers.keys()]) this.drop(id);
  }
}

export function mediaProblem(err, kind, { inFrame = false } = {}) {
  const what = kind === 'cam' ? 'kamera' : 'mikrofon';
  console.warn('[party] media gagal:', kind, err?.name, err?.constraint || '', err?.message || '');
  switch (err?.name) {
    case 'NotAllowedError':
      return inFrame
        ? `Browser memblokir ${what} di dalam tab ini. Buka halaman Sebelahan untuk mengizinkan ${what}, lalu coba lagi.`
        : `Browser memblokir ${what}. Izinkan lewat ikon di sebelah kiri kolom alamat, lalu coba lagi.`;
    case 'NotFoundError': case 'OverconstrainedError': return `${what[0].toUpperCase() + what.slice(1)} tidak ditemukan. Sambungkan dulu, lalu coba lagi.`;
    case 'NotReadableError': case 'AbortError': return `Aplikasi lain sedang memakai ${what}. Tutup aplikasinya, lalu coba lagi.`;
    case 'SecurityError': return `${what[0].toUpperCase() + what.slice(1)} hanya bisa dipakai di alamat aman (https).`;
    default: return `${what[0].toUpperCase() + what.slice(1)} gagal dinyalakan. Coba lagi.`;
  }
}
