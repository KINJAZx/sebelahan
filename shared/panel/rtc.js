// Kamera dan mikrofon antarpeserta via WebRTC mesh (kompatibel Safari WebKit, Chrome, Edge, Firefox).
// Memakai perfect negotiation dengan createOffer/createAnswer eksplisit, pemulihan ICE otomatis,
// dan pembacaan level suara jarak jauh via RTCRtpReceiver/getStats tanpa mengganggu output <audio> Safari.

const AUDIO = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };
const VIDEO = { width: { ideal: 320 }, height: { ideal: 240 }, frameRate: { ideal: 24 } };
const DEFAULT_ICE = [{ urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302'] }];

export class Mesh extends EventTarget {
  constructor({ send, iceServers }) {
    super();
    this.send = send;
    this.iceServers = iceServers?.length ? iceServers : DEFAULT_ICE;
    this.me = null;
    this.session = '';
    this.online = new Map();
    this.peers = new Map();
    this.local = new MediaStream();
  }
  setIceServers(list) {
    if (Array.isArray(list) && list.length) this.iceServers = list;
  }
  emit(type, detail) { this.dispatchEvent(new CustomEvent(type, { detail })); }
  get cam() { return this.local.getVideoTracks().length > 0; }
  get mic() { return this.local.getAudioTracks().length > 0; }

  /** Dipanggil setiap masuk atau masuk ulang ke ruang. */
  reset(me, members) {
    for (const id of [...this.peers.keys()]) this.drop(id);
    this.me = me;
    this.session = members.find((m) => m.id === me)?.session || '';
    this.online.clear();
    for (const m of members) this.setMember(m);
  }
  setMember({ id, online, session }) {
    if (id === this.me) return;
    if (this.online.get(id) !== session || !online) this.drop(id);
    if (!online) { this.online.delete(id); return; }
    if (this.online.get(id) === session) return;
    this.online.set(id, session);
    if (this.cam || this.mic) this.peer(id);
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
      for (const id of this.online.keys()) this.peer(id);
      for (const p of this.peers.values()) {
        if (!p.pc.getSenders().some((s) => s.track === track)) {
          p.pc.addTrack(track, this.local);
          // Paksa negosiasi bila browser tidak langsung memicu onnegotiationneeded.
          p.negotiate(false);
        }
      }
    } else {
      for (const t of tracks()) { t.onended = null; t.stop(); this.unpublish(t); }
    }
    this.emit('local');
  }
  unpublish(track) {
    this.local.removeTrack(track);
    for (const p of this.peers.values()) {
      let removed = false;
      for (const s of p.pc.getSenders()) {
        if (s.track === track) { p.pc.removeTrack(s); removed = true; }
      }
      if (removed) p.negotiate(false);
    }
  }

  peer(id, { deferTracks = false } = {}) {
    let p = this.peers.get(id);
    if (p) return p;
    const pc = new RTCPeerConnection({ iceServers: this.iceServers, bundlePolicy: 'max-bundle' });
    p = {
      id, pc, pair: this.pair(id), polite: this.me < id,
      making: false, processing: false, needNeg: false, needIceRestart: false, ignore: false,
      stream: new MediaStream(), tracks: new Set(),
      queue: Promise.resolve(), waiting: [], retryTimer: 0, checkTimer: 0, restarts: 0,
    };
    this.peers.set(id, p);
    const alive = () => this.peers.get(id) === p;
    const post = (data) => alive() && this.send({ t: 'signal', to: id, data: { ...data, pair: p.pair } });
    p.post = post;

    const armWatchdog = () => {
      clearTimeout(p.checkTimer);
      p.checkTimer = setTimeout(() => {
        if (!alive()) return;
        const st = pc.iceConnectionState;
        if (st !== 'connected' && st !== 'completed' && p.restarts < 3) {
          p.restarts++;
          negotiate(true);
        }
      }, 7000);
    };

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
        const offer = await pc.createOffer(restart ? { iceRestart: true } : undefined);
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
        if ((p.needNeg || p.needIceRestart) && alive() && !p.processing && pc.signalingState === 'stable') negotiate(false);
      }
    };
    p.negotiate = negotiate;
    pc.onnegotiationneeded = () => negotiate(false);

    pc.onicecandidate = ({ candidate }) => {
      if (!candidate || !candidate.candidate) return;
      post({ candidate: candidate.toJSON ? candidate.toJSON() : candidate });
    };

    // Menggabungkan receiver transceiver & track dari ontrack agar Safari WebKit tidak kehilangan stream saat currentDirection terlambat.
    const sync = (force = false) => {
      if (!alive() || pc.signalingState === 'closed') return;
      const stopped = new Set();
      const want = [];
      const addIfLive = (track) => {
        if (!track || track.readyState === 'ended' || stopped.has(track) || want.includes(track)) return;
        want.push(track);
      };
      for (const tr of pc.getTransceivers()) {
        const track = tr.receiver?.track;
        if (!track) continue;
        const dir = tr.currentDirection;
        if (dir === 'inactive' || dir === 'sendonly') { stopped.add(track); p.tracks.delete(track); continue; }
        if ((dir && /recv/.test(dir)) || p.tracks.has(track)) addIfLive(track);
      }
      for (const track of [...p.tracks]) {
        if (track.readyState === 'ended') p.tracks.delete(track);
        else addIfLive(track);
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
      if (!alive() || p.restarts >= 3) return;
      p.restarts++;
      if (typeof pc.restartIce === 'function') pc.restartIce();
      negotiate(true);
    };

    pc.ontrack = (ev) => {
      if (ev.track) {
        p.tracks.add(ev.track);
        ev.track.onunmute = () => sync(true);
        ev.track.onended = () => { p.tracks.delete(ev.track); sync(true); };
      }
      sync(true);
    };
    pc.onsignalingstatechange = () => {
      if (!alive()) return;
      if (pc.signalingState === 'stable') {
        sync(true);
        if ((p.needNeg || p.needIceRestart) && !p.making) negotiate(false);
      }
    };
    pc.oniceconnectionstatechange = () => {
      if (!alive()) return;
      clearTimeout(p.retryTimer);
      const st = pc.iceConnectionState;
      if (st === 'connected' || st === 'completed') {
        clearTimeout(p.checkTimer);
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
      if (pc.connectionState === 'connected') { clearTimeout(p.checkTimer); p.restarts = 0; sync(true); }
      else if (pc.connectionState === 'failed') tryRestart();
      this.emit('peer', { id, state: pc.connectionState });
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
    this.peers.delete(id);
    p.pc.close();
    this.emit('stream', { id, stream: null });
  }

  signal(from, data) {
    if (!this.online.has(from) || data.pair !== this.pair(from)) return;
    const p = this.peer(from, { deferTracks: data.description?.type === 'offer' && !this.peers.has(from) });
    p.queue = p.queue
      .then(() => { const now = this.peers.get(from); return now?.pair === data.pair ? this.process(now, data) : null; })
      .catch((err) => { if (this.peers.get(from)?.pair === data.pair) console.warn('[party] sinyal', err.name); });
  }

  /** Mengganti sambungan yang bertabrakan tanpa memicu onnegotiationneeded sebelum setRemoteDescription selesai. */
  renew(p, { deferTracks = true } = {}) {
    clearTimeout(p.retryTimer);
    clearTimeout(p.checkTimer);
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
        // Tambahkan track lokal setelah remote offer terpasang agar tidak memicu tabrakan negosiasi di Safari.
        if (description.type === 'offer') {
          for (const t of this.local.getTracks()) {
            if (!pc.getSenders().some((s) => s.track === t)) pc.addTrack(t, this.local);
          }
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          const desc = pc.localDescription?.toJSON ? pc.localDescription.toJSON() : { type: answer.type, sdp: answer.sdp };
          p.post({ description: desc });
        }
        for (const c of p.waiting.splice(0)) await pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
        p.sync?.(true);
      } finally {
        p.processing = false;
        if ((p.needNeg || p.needIceRestart) && this.peers.get(p.id) === p && p.pc.signalingState === 'stable') p.negotiate(false);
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
    for (const t of this.local.getTracks()) { t.onended = null; t.stop(); this.local.removeTrack(t); }
    for (const id of [...this.peers.keys()]) this.drop(id);
  }
}

export function mediaProblem(err, kind) {
  const what = kind === 'cam' ? 'kamera' : 'mikrofon';
  console.warn('[party] media gagal:', kind, err?.name, err?.constraint || '', err?.message || '');
  switch (err?.name) {
    case 'NotAllowedError': return `Browser memblokir ${what}. Izinkan lewat ikon di sebelah kiri kolom alamat, lalu coba lagi.`;
    case 'NotFoundError': case 'OverconstrainedError': return `${what[0].toUpperCase() + what.slice(1)} tidak ditemukan. Sambungkan dulu, lalu coba lagi.`;
    case 'NotReadableError': case 'AbortError': return `Aplikasi lain sedang memakai ${what}. Tutup aplikasinya, lalu coba lagi.`;
    case 'SecurityError': return `${what[0].toUpperCase() + what.slice(1)} hanya bisa dipakai di alamat aman (https).`;
    default: return `${what[0].toUpperCase() + what.slice(1)} gagal dinyalakan. Coba lagi.`;
  }
}
