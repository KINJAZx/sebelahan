// Deretan jendela: satu film dipotong untuk beberapa kamar. Kalau waktunya sama, gambarnya bersambung.
import { el } from './api.js';
import { draw, H, jam, LONG, W } from './film.js';
import { SEATS, seat } from '/shared/panel/icons.js';

const calm = matchMedia('(prefers-reduced-motion: reduce)');
const GARIS = 6, SUDUT = 12, PINGGIR = 48; // PINGGIR: ruang kanvas di kiri dan kanan untuk jendela yang diseret

export class Deret {
  /** @param orang [[nama, nomor siluet]]  @param interaktif jendelanya bisa ditekan dan diseret */
  constructor(root, orang, { mulai = 0, interaktif = false, onKabar = () => {}, fokus = 0.5, adegan } = {}) {
    Object.assign(this, { root, onKabar, fokus, adegan, interaktif, playing: !calm.matches, pos: mulai, at: performance.now(), seen: false, dirty: true, tajam: 1, jeda: 30, lama: [] });
    this.canvas = el('canvas', { attrs: { 'aria-hidden': 'true' } }); this.c = this.canvas.getContext('2d');
    this.panes = orang.map(([nama, kursi]) => this.pane(nama, kursi));
    this.isi = el('div', { className: 'deret-isi' }, ...this.panes.map((p) => p.box)); root.append(this.canvas, this.isi);
    if (interaktif) this.panes.forEach((p) => this.wire(p));
    new ResizeObserver(() => this.measure()).observe(root);
    new IntersectionObserver(([e]) => { this.seen = e.isIntersecting; this.dirty = true; }).observe(root);
    this.measure(); requestAnimationFrame((t) => this.loop(t));
  }
  pane(nama, kursi) {
    const p = { nama, kursi, telat: 0, x: 0, v: 0, tarik: false, teks: '' };
    p.orang = el('span', { className: 'penonton' }, seat(kursi, { bg: false })); p.orang.firstChild.setAttribute('aria-hidden', 'true');
    p.label = el('span', { className: 'label' }, p.kiri = el('b', { textContent: nama }), p.kanan = el('span', {}));
    p.box = el(this.interaktif ? 'button' : 'div', { className: 'jendela' }, p.orang, p.label); if (this.interaktif) p.box.type = 'button';
    return p;
  }
  duduk(i, kursi, nama) { const p = this.panes[i]; p.kursi = kursi; p.orang.replaceChildren(seat(kursi, { bg: false })); p.orang.firstChild.setAttribute('aria-hidden', 'true'); if (nama) p.nama = nama; p.teks = ''; this.dirty = true; }
  get now() { return this.pos + (this.playing ? (performance.now() - this.at) / 1000 : 0); }
  set(playing) { this.pos = this.now % LONG; this.at = performance.now(); this.playing = playing; this.dirty = true; }
  measure() {
    const w = this.isi.clientWidth, h = this.isi.clientHeight, dpr = Math.min(2, devicePixelRatio || 1) * this.tajam; if (!w || !h) return;
    this.w = w; this.h = h; this.lantai = this.panes[0].box.clientWidth * 0.2; this.bar = this.panes[0].label.offsetHeight;
    this.pad = this.interaktif ? PINGGIR : 0; this.canvas.width = Math.round((w + this.pad * 2) * dpr); this.canvas.height = Math.round(h * dpr); this.dpr = dpr;
    this.petak = this.panes.map((p) => [p.box.offsetLeft, p.box.offsetWidth]); this.dirty = true; this.paint();
  }

  wire(p) {
    let from = null, moved = false;
    p.box.addEventListener('pointerdown', (e) => { if (e.button) return; from = e.clientX; moved = false; });
    p.box.addEventListener('pointermove', (e) => {
      if (from === null) return; const dx = e.clientX - from; if (!moved && Math.abs(dx) < 7) return;
      if (!moved) { moved = true; p.tarik = true; p.box.setPointerCapture(e.pointerId); p.box.classList.add('ditarik'); if (!this.playing) this.set(true); }
      p.telat = Math.min(9, Math.abs(dx) / 30); p.x = Math.sign(dx) * Math.min(44, Math.abs(dx) * 0.22); this.dirty = true; this.kabari(p);
    });
    const end = () => { if (from === null) return; from = null; if (moved) this.lepas(p); };
    p.box.addEventListener('pointerup', end); p.box.addEventListener('pointercancel', end);
    p.box.addEventListener('click', () => { if (moved) { moved = false; return; } this.tekan(p); });
    p.box.addEventListener('dragstart', (e) => e.preventDefault());
    p.box.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return; e.preventDefault(); clearTimeout(p.tunggu); p.tarik = true;
      p.telat = Math.min(9, Math.max(0, p.telat + (e.key === 'ArrowLeft' ? 1 : -1))); p.x = -p.telat * 6; this.dirty = true; this.kabari(p); p.tunggu = setTimeout(() => this.lepas(p), 1500);
    });
  }
  tekan(p) { this.set(!this.playing); this.onKabar(this.playing ? `${p.nama} menekan putar. Semua menonton lagi.` : `${p.nama} menjeda film. Semua jendela berhenti.`); }
  kabari(p) { const s = Math.round(p.telat); this.onKabar(s ? `${p.nama} tertinggal ${s} detik. Lepas supaya tersusul.` : 'Semua di detik yang sama.'); }
  lepas(p) { p.tarik = false; p.box.classList.remove('ditarik'); if (calm.matches) { p.telat = 0; p.x = 0; } this.dirty = true; this.onKabar(`${p.nama} sudah serempak lagi.`); }
  /** Pembuka: satu jendela tertinggal sebentar, lalu tersambung. */
  async contoh(i) { if (calm.matches) return; const p = this.panes[i]; p.tarik = true; p.telat = 3; p.x = -8; this.dirty = true; await new Promise((r) => setTimeout(r, 1700)); if (p.box.classList.contains('ditarik')) return; p.tarik = false; this.dirty = true; }

  loop(ts) {
    requestAnimationFrame((t) => this.loop(t));
    const dt = Math.min(0.05, (ts - (this.last || ts)) / 1000); this.last = ts;
    if (!this.seen || document.hidden) return;
    let busy = this.dirty || (this.playing && ts - (this.lukis || 0) >= this.jeda);
    for (const p of this.panes) if (!p.tarik && (p.telat || p.x)) {
      busy = true; p.telat = p.telat < 0.04 ? 0 : p.telat * Math.exp(-dt * 9);
      p.v += (-p.x * 420 - p.v * 26) * dt; p.x += p.v * dt; if (Math.abs(p.x) < 0.2 && Math.abs(p.v) < 4) { p.x = 0; p.v = 0; }
    }
    if (busy) { this.dirty = false; this.hemat(ts - (this.lukis || ts)); this.lukis = ts; this.paint(); }
  }
  /** Komputer yang kewalahan mendapat gambar yang lebih ringan, lalu lebih jarang. */
  hemat(jarak) {
    if (!jarak || jarak > 1000) return; this.lama.push(jarak); if (this.lama.length < 24) return;
    const tengah = this.lama.sort((a, b) => a - b)[12]; this.lama = []; if (tengah < this.jeda + 25) return;
    if (this.tajam > 0.5) { this.tajam -= 0.25; this.measure(); } else this.jeda = Math.min(125, this.jeda * 2);
  }
  paint() {
    if (!this.w) return;
    const { c, dpr, w, h, bar } = this, layar = h - this.lantai - bar, t0 = this.now, skala = Math.max(w / W, layar / H), kiri = Math.min(0, Math.max(w - W * skala, w / 2 - W * skala * this.fokus)), atas = (layar - H * skala) * 0.62;
    c.setTransform(dpr, 0, 0, dpr, this.pad * dpr, 0); c.clearRect(-this.pad, 0, w + this.pad * 2, h);
    this.panes.forEach((p, i) => {
      const [x, lebar] = this.petak[i], t = Math.max(0, t0 - p.telat), y = p.telat * 3.2;
      c.save(); c.translate(p.x, y); c.beginPath(); c.roundRect(x, 0, lebar, h, SUDUT); c.clip();
      c.save(); c.translate(kiri, atas); c.scale(skala, skala); draw(c, t, this.adegan); c.restore();
      c.fillStyle = SEATS[p.kursi][1]; c.fillRect(x, layar, lebar, h - layar);
      c.fillStyle = '#1E0610'; c.fillRect(x, layar, lebar, GARIS); c.fillStyle = '#FF5C2E'; const maju = w * ((t % LONG) / LONG); if (maju > x) c.fillRect(x, layar, Math.min(lebar, maju - x), GARIS);
      c.fillStyle = Math.round(p.telat) ? '#FF5C2E' : '#1E0610'; c.fillRect(x, h - bar - 1, lebar, bar + 1); // di bawah label, supaya sudutnya bersih
      c.restore();
      const geser = p.x || y ? `translate(${p.x.toFixed(1)}px, ${y.toFixed(1)}px)` : ''; if (p.box.style.transform !== geser) p.box.style.transform = geser;
      const s = Math.round(p.telat), teks = s ? `−${s} dtk` : jam(t % LONG);
      if (p.teks !== teks + this.playing) {
        p.teks = teks + this.playing; p.kiri.textContent = p.nama; p.kanan.textContent = teks; p.box.classList.toggle('telat', !!s); p.box.classList.toggle('jeda', !this.playing);
        if (this.interaktif) { const a = `Jendela ${p.nama}. ${this.playing ? 'Jeda' : 'Putar'} untuk semua orang`; if (p.box.getAttribute('aria-label') !== a) p.box.setAttribute('aria-label', a); }
      }
    });
  }
}
