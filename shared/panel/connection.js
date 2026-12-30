// Soket ke server Sebelahan: masuk ruang, menyambung ulang sendiri, dan menyamakan jam.
import { ClockSync } from '../sync.js';

export class Connection extends EventTarget {
  constructor(server) {
    super();
    this.url = new URL('/ws', server); this.url.protocol = this.url.protocol === 'https:' ? 'wss:' : 'ws:';
    this.clock = new ClockSync(); this.tries = 0; this.closed = false; this.status = 'idle'; this.pings = new Map(); this.pingId = 0;
    this.onOnline = () => { if (this.status === 'retry') { clearTimeout(this.retry); this.open(); } };
    globalThis.addEventListener?.('online', this.onOnline);
  }
  /** first: pesan create atau join. Setelah masuk, sambung ulang memakai akun yang sama. */
  start(first) { this.entry = first; this.open(); }
  serverNow() { return this.clock.toServer(Date.now()); }
  setStatus(s) { if (this.status !== s) { this.status = s; this.emit('status', s); } }
  emit(type, detail) { this.dispatchEvent(new CustomEvent(type, { detail })); }
  on(type, fn) { this.addEventListener(type, (e) => fn(e.detail)); return this; }

  open() {
    if (this.closed) return;
    this.setStatus(this.tries ? 'retry' : 'connecting');
    const ws = this.ws = new WebSocket(this.url);
    const giveUp = setTimeout(() => ws.close(), 8000);
    ws.onopen = () => {
      clearTimeout(giveUp);
      this.pings.clear();
      for (let i = 0; i < 4; i++) setTimeout(() => this.ping(), i * 150);
      clearInterval(this.pinger); this.pinger = setInterval(() => this.ping(), 15_000);
      this.raw(this.entry);
    };
    ws.onmessage = (e) => { if (ws === this.ws) this.receive(JSON.parse(e.data)); };
    ws.onclose = () => {
      clearTimeout(giveUp); clearInterval(this.pinger);
      if (this.closed || ws !== this.ws) return;
      this.tries++;
      this.setStatus('retry');
      const wait = Math.min(15_000, 400 * 2 ** Math.min(this.tries, 6)) * (0.7 + Math.random() * 0.6);
      this.retry = setTimeout(() => this.open(), wait);
    };
  }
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
    if (msg.t === 'joined') {
      this.tries = 0;
      this.entry = { t: 'join', room: msg.room };
      if (!this.clock.ready) this.clock.add(Date.now(), Date.now(), msg.serverTime);
      this.setStatus('online');
    }
    if (msg.t === 'error' && (msg.fatal || msg.code === 'replaced')) this.stop(msg.code);
    this.emit('message', msg);
  }
  raw(msg) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(msg)); }
  send(msg) { if (this.status === 'online') this.raw(msg); }
  stop(reason = 'leave') {
    if (this.closed) return;
    if (reason === 'leave') this.send({ t: 'leave' });
    this.closed = true; clearTimeout(this.retry); clearInterval(this.pinger); globalThis.removeEventListener?.('online', this.onOnline);
    this.ws?.close(); this.setStatus('ended');
  }
}
