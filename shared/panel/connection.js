// Soket ke server Sebelahan: masuk ruang, menyambung ulang sendiri, dan menyamakan jam.
import { ClockSync } from '../sync.js';

export class Connection extends EventTarget {
  constructor(server, { getTicket = null } = {}) {
    super();
    this.url = new URL('/ws', server); this.url.protocol = this.url.protocol === 'https:' ? 'wss:' : 'ws:';
    this.getTicket = getTicket;
    this.clock = new ClockSync(); this.tries = 0; this.closed = false; this.status = 'idle'; this.pings = new Map(); this.pingId = 0;
    this.onOnline = () => { if (this.status === 'retry') { clearTimeout(this.retry); this.open(); } };
    globalThis.addEventListener?.('online', this.onOnline);
  }
  async alamat() {
    if (!this.getTicket) return this.url;
    const tiket = await this.getTicket();
    if (!tiket) return null;
    const u = new URL(this.url); u.searchParams.set('ticket', tiket); return u;
  }
  /** first: pesan create atau join. Setelah masuk, sambung ulang memakai akun yang sama. */
  start(first) { this.entry = first; this.open(); }
  serverNow() { return this.clock.toServer(Date.now()); }
  setStatus(s) { if (this.status !== s) { this.status = s; this.emit('status', s); } }
  emit(type, detail) { this.dispatchEvent(new CustomEvent(type, { detail })); }
  on(type, fn) { this.addEventListener(type, (e) => fn(e.detail)); return this; }

  async open() {
    if (this.closed) return;
    this.setStatus(this.tries ? 'retry' : 'connecting');
    let u;
    try { u = await this.alamat(); } catch { u = undefined; }
    if (this.closed) return;
    if (u === null) return this.receive({ t: 'error', code: 'auth', fatal: true, message: 'Masuk ke Sebelahan dulu.' });
    if (!u) { this.tries++; this.setStatus('retry'); this.retry = setTimeout(() => this.open(), Math.min(15_000, 500 * 2 ** Math.min(this.tries, 5))); return; }
    const ws = this.ws = new WebSocket(u);
    const giveUp = setTimeout(() => ws.close(), 8000);
    ws.onopen = () => {
      clearTimeout(giveUp);
      this.pings.clear();
      for (let i = 0; i < 4; i++) setTimeout(() => this.ping(), i * 150);
      clearInterval(this.pinger); this.pinger = setInterval(() => this.ping(), 15_000);
      this.raw(this.entry);
    };
    this.dengar(ws, giveUp);
  }
  dengar(ws, giveUp) {
    ws.onmessage = (e) => { if (ws === this.ws || ws === this.lama) this.receive(JSON.parse(e.data)); };
    ws.onclose = () => {
      clearTimeout(giveUp); if (ws !== this.ws) return;
      clearInterval(this.pinger); if (this.closed) return;
      this.tries++;
      this.setStatus('retry');
      const wait = Math.min(15_000, 400 * 2 ** Math.min(this.tries, 6)) * (0.7 + Math.random() * 0.6);
      this.retry = setTimeout(() => this.open(), wait);
    };
  }
  /** Server minta pindah soket (tempat server ini berjalan membatasi umur koneksi). Soket lama dipakai sampai yang baru siap. */
  async pindah() {
    if (this.status !== 'online' || this.baru) return;
    const lama = this.ws;
    let u;
    try { u = await this.alamat(); } catch { u = null; }
    if (!u || this.closed || this.ws !== lama || this.baru) return;
    const ws = this.baru = new WebSocket(u), batal = () => { clearTimeout(batas); if (this.baru === ws) this.baru = null; ws.onclose = null; ws.close(); this.lepasTunda(); }, batas = setTimeout(batal, 8000);
    ws.onclose = batal;
    // Pesan yang dibuat selama pindah ditahan sebentar supaya tidak jatuh di antara dua soket.
    ws.onopen = () => { if (this.closed) return batal(); this.tunda = []; ws.send(JSON.stringify({ ...this.entry, lanjut: this.sesi })); };
    ws.onmessage = (e) => {
      const msg = JSON.parse(e.data); if (msg.t !== 'joined') return; clearTimeout(batas);
      if (this.closed || this.ws !== lama) return batal();
      this.baru = null; this.lama = lama; this.ws = ws; this.dengar(ws); this.lepasTunda(); setTimeout(() => { if (this.lama === lama) this.lama = null; lama.close(); }, 1000);
      if (!msg.lanjut) this.receive(msg);
    };
  }
  lepasTunda() { const isi = this.tunda; this.tunda = null; for (const m of isi || []) this.raw(m); }
  ping() {
    if (this.ws.readyState !== 1) return;
    const c = ++this.pingId; this.pings.set(c, Date.now()); this.raw({ t: 'ping', c });
    const ws = this.ws;
    setTimeout(() => { if (this.pings.delete(c) && ws === this.ws && ws.readyState === 1) ws.close(); }, 12_000);
  }
  receive(msg) {
    if (msg.t === 'pong') {
      const at = this.pings.get(msg.c);
      if (at !== undefined) { this.pings.delete(msg.c); this.clock.add(at, Date.now(), msg.serverTime); this.emit('clock', this.clock.offset); }
      return;
    }
    if (msg.t === 'pindah') return this.pindah();
    if (msg.t === 'joined') {
      this.sesi = msg.members?.find((m) => m.id === msg.you)?.session;
      this.tries = 0;
      this.entry = { t: 'join', room: msg.room };
      if (!this.clock.ready) this.clock.add(Date.now(), Date.now(), msg.serverTime);
      this.setStatus('online');
    }
    if (msg.t === 'error' && (msg.fatal || msg.code === 'replaced')) this.stop(msg.code);
    this.emit('message', msg);
  }
  raw(msg) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(msg)); }
  send(msg) { if (this.status !== 'online') return; if (this.tunda) this.tunda.push(msg); else this.raw(msg); }
  stop(reason = 'leave') {
    if (this.closed) return;
    if (reason === 'leave') this.send({ t: 'leave' });
    this.closed = true; clearTimeout(this.retry); clearInterval(this.pinger); globalThis.removeEventListener?.('online', this.onOnline);
    this.baru?.close(); this.ws?.close(); this.setStatus('ended');
  }
}
