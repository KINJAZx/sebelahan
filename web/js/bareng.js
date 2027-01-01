// Party untuk layanan yang filmnya dibuka di tab sendiri, misalnya Netflix.
// Filmnya terbuka di tab layanan itu sendiri. Di sini ada jam bersama, hitung mundur, kontrol maju/mundur, dan sidebar yang melayang di atas film.
import { MEREK } from '/shared/merek.js';
import { el } from './api.js';
import { bisaSamping, bukaBerdua, bukaJendela, bukaSamping, dandani, fokusFilm, titipan } from './langsung.js';
import { logo } from '/shared/logo/logo.js';
import { resolveVideo, serviceById } from '/shared/services.js';
import { targetPosition } from '/shared/sync.js';

const dua = (n) => String(n).padStart(2, '0');
export const tulisWaktu = (s) => { const n = Math.floor(s), j = Math.floor(n / 3600); return `${j ? `${j}:` : ''}${j ? dua(Math.floor(n / 60) % 60) : Math.floor(n / 60)}:${dua(n % 60)}`; };
/** "1:02:30", "62:30", atau "90" (menit) menjadi detik. */
export function bacaWaktu(teks) {
  const m = /^\s*(\d{1,3})(?:[:.](\d{1,2}))?(?:[:.](\d{1,2}))?\s*$/.exec(teks); if (!m) return null;
  const [a, b, c] = [m[1], m[2], m[3]].map((x) => (x === undefined ? null : Number(x))); if (b > 59 || c > 59) return null;
  const s = c !== null ? a * 3600 + b * 60 + c : b !== null ? a * 60 + b : a * 60; return s < 86_400 ? s : null;
}

export class Bareng {
  /** @param box tempat di halaman  @param sisi kolom panel  @param panel() panel yang sedang dipakai */
  constructor({ box, sisi, panel, saatMelayang = () => {}, modeSamping = false }) {
    Object.assign(this, { box, sisi, panel, saatMelayang, modeSamping }); this.playback = null; this.video = null; this.jendela = null; this.jam = []; this.suara = [];
    setInterval(() => this.lukis(), 250);
  }
  get aktif() { return !!this.video; }
  get infoLayanan() { return serviceById(this.video.service); }
  get layanan() { return this.infoLayanan.name; }
  now() { return this.panel().conn.serverNow(); }

  tampil(video) {
    // Sambungan yang pulih mengirim video yang sama; jangan ganggu isian yang sedang diketik.
    const sama = this.video && ['service', 'url', 'title'].every((k) => (this.video[k] || '') === (video[k] || '')); this.video = video;
    if (this.navLink) this.navLink.href = video.url;
    if (sama) return this.lukis();
    if (this.modeSamping) { this.susunSamping(); return this.lukis(); }
    this.box.hidden = false; document.body.classList.add('bareng'); this.susun(); this.lukis();
  }
  tutup() { if (!this.video) return; this.video = null; this.jendela?.close(); this.diam(); this.sampingKepala?.remove(); this.sampingKepala = null; this.jamSisi = null; this.sisi.classList.remove('sisi-berkontrol'); this.box.hidden = true; this.box.replaceChildren(); this.jam = []; document.body.classList.remove('bareng'); }

  /** Mode jendela sidebar samping khusus Safari & Firefox desktop (?sidebar=1). */
  susunSamping() {
    document.body.classList.add('layang', 'mode-samping');
    document.title = `${MEREK} · ${this.layanan}`;
    if (this.sampingSiap) {
      if (this.navLink) this.navLink.href = this.video.url;
      if (this.navLabel) this.navLabel.textContent = this.layanan;
      return;
    }
    this.sampingSiap = true;
    const ikon = el('img', { src: '/assets/ikon.svg', alt: '', width: 20, height: 20 });
    this.navLabel = el('b', { textContent: this.layanan });
    this.navLink = el('a', { className: 'layang-link', href: this.video.url, target: '_blank', rel: 'noopener', textContent: `Ke ${this.layanan}`, title: `Fokus ke ${this.layanan}`, onclick: (e) => { e.preventDefault(); fokusFilm(this.video.url); } });
    const penuh = el('a', { className: 'layang-tutup', href: location.pathname, textContent: 'Penuh', title: 'Buka tampilan ruang penuh' });
    const nav = el('header', { className: 'layang-nav' },
      el('div', { className: 'layang-merek', asli: true }, ikon, el('span', { textContent: MEREK }), this.navLabel),
      el('div', { className: 'layang-nav-aksi' }, this.navLink, penuh),
    );
    const jam = this.buatJam();
    this.sisi.prepend(nav, jam.akar);
  }

  setPlayback(playback, { oleh = '' } = {}) {
    const dulu = this.playback; this.playback = playback; if (!this.aktif) return;
    this.oleh = dulu?.playing && !playback.playing ? oleh : ''; this.diam();
    const sisa = (playback.at - this.now()) / 1000;
    if (playback.playing && sisa > 0) this.bunyikan([3, 2, 1, 0].filter((n) => n < sisa).map((n) => [sisa - n, n ? 520 : 880]));
    else if (dulu?.playing && !playback.playing) this.bunyikan([[0, 330]]);
    this.lukis();
  }

  // --- Bunyi hitungan, supaya terdengar walau matanya sedang di film
  bunyikan(nada) {
    const a = this.audio; if (!a || a.state !== 'running') return;
    this.suara = nada.map(([kapan, hz]) => { const o = a.createOscillator(), g = a.createGain(), t = a.currentTime + kapan; o.frequency.value = hz; g.gain.setValueAtTime(0.12, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.22); o.connect(g).connect(a.destination); o.start(t); o.stop(t + 0.24); return o; });
  }
  diam() { for (const o of this.suara) try { o.stop(); } catch { /* sudah selesai */ } this.suara = []; }
  siapkanBunyi() { this.audio ||= new AudioContext(); if (this.audio.state === 'suspended') this.audio.resume(); this.panel()?.playAll?.(); }

  // --- Jam bersama, dipakai di halaman dan di sidebar melayang
  buatJam() {
    const angka = el('p', { className: 'jam-angka', asli: true }), kata = el('p', { className: 'jam-kata', attrs: { role: 'status' } });
    const utama = el('button', { type: 'button', className: 'tombol', onclick: () => this.tekan() });
    const mundur = el('button', { type: 'button', className: 'tombol garis jam-geser', textContent: '-10d', title: 'Mundur 10 detik', attrs: { 'aria-label': 'Mundur 10 detik' }, onclick: () => this.geser(-10) });
    const maju = el('button', { type: 'button', className: 'tombol garis jam-geser', textContent: '+10d', title: 'Maju 10 detik', attrs: { 'aria-label': 'Maju 10 detik' }, onclick: () => this.geser(10) });
    const atur = el('button', { type: 'button', className: 'tombol garis', textContent: 'Atur waktu', onclick: () => { form.hidden = false; tombol.hidden = true; isian.value = tulisWaktu(targetPosition(this.playback, this.now())); isian.select(); isian.focus(); } });
    const isian = el('input', { type: 'text', inputMode: 'numeric', autocomplete: 'off', attrs: { 'aria-label': 'Waktu film, misalnya 12:30' }, oninput: () => isian.removeAttribute('aria-invalid') });
    const tombol = el('div', { className: 'aksi' }, utama, el('span', { className: 'jam-step' }, mundur, maju), atur), selesai = () => { form.hidden = true; tombol.hidden = false; atur.focus(); };
    const form = el('form', { className: 'jam-atur', hidden: true, onsubmit: (e) => { e.preventDefault(); const s = bacaWaktu(isian.value); if (s === null) { isian.setAttribute('aria-invalid', 'true'); return isian.focus(); } this.kirim(false, s, { aba: false, geser: true }); selesai(); }, onkeydown: (e) => { if (e.key === 'Escape') { e.stopPropagation(); selesai(); } } }, isian, el('button', { type: 'submit', className: 'tombol', textContent: 'Pakai' }));
    const akar = el('div', { className: 'jam' }, el('div', { className: 'jam-isi' }, angka, kata), tombol, form);
    const jam = { akar, angka, kata, utama, mundur, maju, atur }; this.jam.push(jam); return jam;
  }
  kirim(playing, position, { aba = playing, geser = false } = {}) {
    this.panel().send({ t: 'play', playing, position, at: this.now(), ...(aba ? { aba: true } : {}), ...(geser ? { geser: true } : {}), ...(this.video.videoId ? { videoId: this.video.videoId } : {}) });
  }
  tekan() {
    this.siapkanBunyi();
    const mulai = !this.playback.playing;
    this.kirim(mulai, targetPosition(this.playback, this.now()));
    if (mulai && titipan.film && !titipan.film.closed) setTimeout(() => { try { titipan.film?.focus(); } catch { /* abaikan */ } }, 120);
  }
  geser(detik) {
    if (!this.playback) return;
    this.siapkanBunyi();
    const pos = Math.max(0, targetPosition(this.playback, this.now()) + detik);
    this.kirim(this.playback.playing, pos, { aba: false, geser: true });
  }
  lukis() {
    if (!this.aktif || !this.playback) return;
    const p = this.playback, sisa = (p.at - this.now()) / 1000, pos = targetPosition(p, this.now()), hitung = p.playing && sisa > 0, baru = p.playing && sisa > -3, boleh = this.panel().mayControl;
    const kata = hitung ? `Siap-siap tekan putar di ${this.layanan}` : baru ? 'Putar sekarang' : p.playing ? 'Filmmu harusnya di waktu ini' : this.oleh ? `${this.oleh} menjeda. Jeda filmmu juga.` : 'Samakan filmmu ke waktu ini, lalu jeda';
    for (const j of this.jam) {
      const angka = hitung ? String(Math.ceil(sisa)) : tulisWaktu(pos); if (j.angka.textContent !== angka) j.angka.textContent = angka; if (j.kata.textContent !== kata) j.kata.textContent = kata;
      const label = p.playing ? 'Jeda bareng' : 'Putar bareng'; if (j.utama.textContent !== label) j.utama.textContent = label;
      j.akar.classList.toggle('hitung', hitung); j.utama.disabled = j.mundur.disabled = j.maju.disabled = j.atur.disabled = !boleh; j.utama.title = boleh ? '' : 'Dikunci oleh host';
    }
  }

  // --- Isi halaman
  susun() {
    this.jam = this.jam.filter((j) => j === this.jamKecil || j === this.jamSisi); const info = this.infoLayanan, nama = info.name, v = this.video, bisa = 'documentPictureInPicture' in window, samping = bisaSamping();
    if (samping && !this.sampingKepala) {
      const ikon = el('img', { src: '/assets/ikon.svg', alt: '', width: 20, height: 20 });
      this.sisiLabel = el('b', { textContent: nama });
      const keFilm = el('button', { type: 'button', className: 'layang-link', textContent: `Ke ${nama}`, title: `Fokuskan jendela ${nama}`, onclick: () => { this.siapkanBunyi(); fokusFilm(this.video.url); } });
      const pisah = el('button', { type: 'button', className: 'layang-tutup', textContent: 'Pisahkan', title: 'Pisahkan sidebar ke jendela sendiri agar tidak menimpa film', onclick: () => { this.siapkanBunyi(); const w = bukaSamping(`${location.pathname}?sidebar=1`); if (w && !w.closed) w.focus(); } });
      const nav = el('header', { className: 'layang-nav' },
        el('div', { className: 'layang-merek', asli: true }, ikon, this.sisiLabel),
        el('div', { className: 'layang-nav-aksi' }, keFilm, pisah),
      );
      this.jamSisi = this.buatJam();
      this.sampingKepala = el('div', { className: 'sisi-samping-kepala' }, nav, this.jamSisi.akar);
      this.sisi.classList.add('sisi-berkontrol');
      this.sisi.prepend(this.sampingKepala);
    } else if (this.sisiLabel) {
      this.sisiLabel.textContent = nama;
    }
    const buka = el('a', { className: 'tombol', href: v.url, target: '_blank', rel: 'noopener', textContent: `Buka ${nama}`, onclick: (e) => { this.siapkanBunyi(); if (bisa && !this.jendela) this.layang(); else if (samping) { e.preventDefault(); const { film, samping: sb } = bukaBerdua(v.url, `${location.pathname}?sidebar=1`); if (sb && !sb.closed) sb.focus(); else if (!film) window.open(v.url, '_blank', 'noopener'); } } });
    this.tombolLayang = bisa ? el('button', { type: 'button', className: 'tombol garis', onclick: () => { this.siapkanBunyi(); if (this.jendela) this.jendela.close(); else this.layang(); } }) : null;
    const tombolSamping = samping ? el('button', { type: 'button', className: 'tombol garis bareng-samping', textContent: 'Buka sidebar samping', onclick: () => { this.siapkanBunyi(); bukaSamping(`${location.pathname}?sidebar=1`); } }) : null;
    const galat = el('p', { className: 'galat', attrs: { role: 'alert' } }), isi = el('input', { id: 'film', type: 'text', maxLength: 500, autocomplete: 'off', placeholder: 'Judul atau link', oninput: () => { galat.textContent = ''; } });
    const film = el('form', { className: 'nama-film', onsubmit: (e) => {
      e.preventDefault(); const teks = isi.value.trim(); if (!teks) return isi.focus();
      const hit = resolveVideo(teks); if (!hit && /^https?:|^www\./i.test(teks)) { galat.textContent = 'Link itu tidak menuju video. Tulis judulnya saja juga bisa.'; return; }
      isi.value = ''; this.panel().send(hit ? { t: 'video', url: hit.url, playing: false } : { t: 'video', title: teks });
    } }, el('label', { htmlFor: 'film', textContent: v.title ? 'Ganti film' : 'Film apa yang ditonton?' }), el('div', {}, isi, el('button', { type: 'submit', className: 'tombol garis', textContent: 'Simpan' })), galat);
    const lama = this.box.querySelector('#film'), fokus = lama && lama === document.activeElement; if (lama) isi.value = lama.value;
    this.box.replaceChildren(el('div', { className: 'bareng-isi' },
      el('div', { className: 'bareng-atas' }, el('div', { className: 'bareng-logo' }, logo(v.service, { luas: 5200 })), el('div', {}, el('h1', { textContent: v.title || `Nonton ${nama} bareng`, asli: !!v.title }), el('p', { textContent: bisa ? `${nama} terbuka di tab baru, dan sidebar party melayang di atasnya.` : `${nama} terbuka di tab baru. Taruh jendelanya di sebelah jendela ini, atau pakai tombol Buka sidebar samping.` }))),
      el('p', { className: 'aksi' }, buka, ...(bisa ? [this.tombolLayang] : []), ...(tombolSamping ? [tombolSamping] : [])),
      this.buatJam().akar,
      el('ol', { className: 'bareng-cara' }, el('li', { textContent: `Buka ${nama} dan pilih filmnya. Masuk dengan akunmu sendiri kalau diminta.` }), el('li', { textContent: 'Samakan filmmu ke waktu party, lalu jeda.' }), el('li', { textContent: 'Tekan Putar bareng, -10d/+10d, atau Atur waktu. Setiap aksi tercatat di chat beserta pelakunya.' })),
      film, el('p', { className: 'bareng-hp', textContent: 'Di HP, paling enak menonton di TV atau laptop dan memakai HP ini untuk partynya.' })));
    if (fokus) isi.focus(); this.tulisLayang();
  }
  tulisLayang() { if (this.tombolLayang) this.tombolLayang.textContent = this.jendela ? 'Kembalikan panel' : 'Layangkan panel'; }

  // --- Navbar + Sidebar melayang
  /** @param siap jendela yang sudah dibuka lebih dulu, saat logonya diklik */
  async layang(siap) {
    const w = siap || await bukaJendela(); if (!w || w.closed) return;
    if (!this.aktif) return w.close();
    this.jendela = w; const d = dandani(w); d.title = `${MEREK} · ${this.layanan}`; d.body.replaceChildren(); this.saatMelayang();
    const ikon = el('img', { src: new URL('/assets/ikon.svg', location.origin).href, alt: '', width: 20, height: 20 });
    this.navLink = el('a', { className: 'layang-link', href: this.video.url, target: '_blank', rel: 'noopener', textContent: 'Beranda', title: `Buka ${this.layanan}` });
    const nav = el('header', { className: 'layang-nav' },
      el('div', { className: 'layang-merek', asli: true }, ikon, el('span', { textContent: MEREK }), el('b', { textContent: this.layanan })),
      el('div', { className: 'layang-nav-aksi' }, this.navLink, el('button', { type: 'button', className: 'layang-tutup', textContent: 'Kembalikan', title: `Kembalikan panel ke tab ${MEREK}`, onclick: () => w.close() })),
    );
    this.jamKecil = this.buatJam(); const akar = this.panel().root;
    d.body.append(nav, this.jamKecil.akar, akar); this.panel().pindah();
    // Halaman yang tertutup tab lain memperlambat pewaktunya; jendela melayang tidak.
    w.setInterval(() => this.lukis(), 200);
    this.ganti = el('div', { className: 'sisi-kosong' }, el('p', { textContent: 'Sidebar party sedang melayang di atas film.' }), el('button', { type: 'button', className: 'tombol garis', textContent: 'Kembalikan ke sini', onclick: () => w.close() })); this.sisi.append(this.ganti);
    w.addEventListener('pagehide', () => { this.jendela = null; this.navLink = null; this.jam = this.jam.filter((j) => j !== this.jamKecil); this.jamKecil = null; this.ganti.remove(); this.sisi.append(akar); this.panel().pindah(); this.tulisLayang(); }, { once: true });
    this.tulisLayang(); this.lukis();
  }
}
