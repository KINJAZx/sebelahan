// Kamera dan mikrofon antarpeserta, langsung dari browser ke browser (WebRTC mesh).
// Memakai pola "perfect negotiation" supaya tawaran yang bertabrakan tetap selesai.
// Setiap kedatangan ke ruang punya nomor sesi dari server. Sepasang sesi menandai satu sambungan,
// jadi sinyal milik sambungan lama selalu dikenali dan diabaikan.

const AUDIO = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };
const VIDEO = { width: { ideal: 320 }, height: { ideal: 240 }, frameRate: { ideal: 24 } };
const DEFAULT_ICE = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }];

export class Mesh extends EventTarget {
  constructor({ send, iceServers }) {
    super();
    this.send = send; this.iceServers = iceServers?.length ? iceServers : DEFAULT_ICE; this.me = null; this.session = ''; this.online = new Map(); this.peers = new Map();
    this.local = new MediaStream();
  }
  emit(type, detail) { this.dispatchEvent(new CustomEvent(type, { detail })); }
  get cam() { return this.local.getVideoTracks().length > 0; }
  get mic() { return this.local.getAudioTracks().length > 0; }

  /** Dipanggil setiap masuk atau masuk ulang ke ruang. */
  reset(me, members) {
    for (const id of [...this.peers.keys()]) this.drop(id);
    this.me = me; this.session = members.find((m) => m.id === me).session; this.online.clear();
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
      for (const p of this.peers.values()) if (!p.pc.getSenders().some((s) => s.track === track)) p.pc.addTrack(track, this.local);
    } else for (const t of tracks()) { t.onended = null; t.stop(); this.unpublish(t); }
    this.emit('local');
  }
  unpublish(track) {
    this.local.removeTrack(track);
    for (const p of this.peers.values()) for (const s of p.pc.getSenders()) if (s.track === track) p.pc.removeTrack(s);
  }

  peer(id) {
    let p = this.peers.get(id);
    if (p) return p;
    const pc = new RTCPeerConnection({ iceServers: this.iceServers });
    p = { id, pc, pair: this.pair(id), polite: this.me < id, making: false, needNeg: false, ignore: false, stream: new MediaStream(), queue: Promise.resolve(), waiting: [], retryTimer: 0, restarts: 0 };
    this.peers.set(id, p);
    const alive = () => this.peers.get(id) === p;
    const post = (data) => alive() && this.send({ t: 'signal', to: id, data: { ...data, pair: p.pair } });
    p.post = post;
    const negotiate = async () => {
      if (!alive() || pc.signalingState === 'closed') return;
      if (p.making || pc.signalingState !== 'stable') { p.needNeg = true; return; }
      p.needNeg = false;
      try {
        p.making = true;
        await pc.setLocalDescription();
        const desc = pc.localDescription?.toJSON ? pc.localDescription.toJSON() : pc.localDescription;
        post({ description: desc });
      } catch (err) {
        if (alive()) console.warn('[party] negosiasi', err.name);
      } finally {
        p.making = false;
        if (p.needNeg && alive() && pc.signalingState === 'stable') negotiate();
      }
    };
    p.negotiate = negotiate;
    pc.onnegotiationneeded = negotiate;
    pc.onicecandidate = ({ candidate }) => {
      if (candidate) post({ candidate: candidate.toJSON ? candidate.toJSON() : candidate });
    };
    // Dihitung dari arah yang disepakati, karena kejadian "track" bisa hilang saat tawaran bertabrakan.
    const sync = (force = false) => {
      if (!alive() || pc.signalingState !== 'stable') return;
      const want = pc.getTransceivers()
        .filter((t) => /recv/.test(t.currentDirection || '') && t.receiver?.track && t.receiver.track.readyState !== 'ended')
        .map((t) => t.receiver.track);
      const have = p.stream.getTracks();
      const same = want.length === have.length && want.every((t) => have.includes(t));
      if (!same) {
        for (const t of have) if (!want.includes(t)) p.stream.removeTrack(t);
        for (const t of want) if (!have.includes(t)) p.stream.addTrack(t);
      }
      if (!same || force) this.emit('stream', { id, stream: p.stream });
    };
    const tryRestart = () => {
      if (!alive() || p.restarts >= 2) return;
      p.restarts++;
      pc.restartIce();
    };
    pc.ontrack = (ev) => {
      if (ev.track) ev.track.onunmute = () => sync(true);
      sync();
    };
    pc.onsignalingstatechange = () => {
      if (!alive()) return;
      sync();
      if (pc.signalingState === 'stable' && p.needNeg && !p.making) negotiate();
    };
    pc.oniceconnectionstatechange = () => {
      if (!alive()) return;
      clearTimeout(p.retryTimer);
      if (pc.iceConnectionState === 'connected' || pc.iceConnectionState === 'completed') { p.restarts = 0; sync(true); }
      else if (pc.iceConnectionState === 'disconnected') p.retryTimer = setTimeout(() => { if (alive() && pc.iceConnectionState === 'disconnected') tryRestart(); }, 3500);
      else if (pc.iceConnectionState === 'failed') { tryRestart(); this.emit('peer', { id, state: 'failed' }); }
    };
    pc.onconnectionstatechange = () => {
      if (!alive()) return;
      if (pc.connectionState === 'connected') { p.restarts = 0; sync(true); }
      else if (pc.connectionState === 'failed') tryRestart();
      this.emit('peer', { id, state: pc.connectionState });
    };
    for (const t of this.local.getTracks()) pc.addTrack(t, this.local);
    return p;
  }
  drop(id) {
    const p = this.peers.get(id);
    if (!p) return;
    clearTimeout(p.retryTimer);
    this.peers.delete(id); p.pc.close();
    this.emit('stream', { id, stream: null });
  }

  signal(from, data) {
    if (!this.online.has(from) || data.pair !== this.pair(from)) return;
    const p = this.peer(from);
    // Sambungannya dicari saat giliran tiba, karena bisa sudah diganti oleh sinyal sebelumnya.
    p.queue = p.queue.then(() => { const now = this.peers.get(from); return now?.pair === data.pair ? this.process(now, data) : null; }).catch((err) => { if (this.peers.get(from)?.pair === data.pair) console.warn('[party] sinyal', err.name); });
  }
  /** Mengganti sambungan yang belum pernah jadi dengan yang baru, tanpa memutus antrean sinyalnya. */
  renew(p) {
    this.peers.delete(p.id); p.pc.close();
    const fresh = this.peer(p.id); fresh.queue = p.queue; return fresh;
  }
  async process(p, { description, candidate }) {
    let { pc } = p;
    if (pc.signalingState === 'closed') return;
    if (description) {
      const clash = description.type === 'offer' && (p.making || pc.signalingState !== 'stable');
      p.ignore = !p.polite && clash;
      if (p.ignore) return;
      // Membatalkan tawaran pertama membuat Chrome kadang berhenti mencari jalur jaringan, jadi mulai dari sambungan baru.
      if (clash && !pc.currentRemoteDescription) { p = this.renew(p); ({ pc } = p); }
      await pc.setRemoteDescription(description);
      for (const c of p.waiting.splice(0)) await pc.addIceCandidate(c).catch(() => {});
      if (description.type === 'offer') {
        await pc.setLocalDescription();
        const desc = pc.localDescription?.toJSON ? pc.localDescription.toJSON() : pc.localDescription;
        p.post({ description: desc });
      }
    } else if (candidate) {
      if (!pc.remoteDescription) { p.waiting.push(candidate); return; }
      try { await pc.addIceCandidate(candidate); } catch (err) { if (!p.ignore) throw err; }
    }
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
