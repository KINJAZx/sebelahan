// Party di tab layanan: jam bersama, hitung mundur, dan navbar + panel party yang melayang di atas beranda layanan.
import { MEREK } from '/shared/merek.js';
import { el } from './api.js';
import { bukaJendela, dandani } from './langsung.js';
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
  /** @param box tempat di halaman  @param sisi kolom panel  @param panel() panel yang sedang dipakai  @param pilihVideo() opsional untuk beranda YouTube di dalam ruang */
  constructor({ box, sisi, panel, saatMelayang = () => {}, pilihVideo = null }) {
    Object.assign(this, { box, sisi, panel, saatMelayang, pilihVideo }); this.playback = null; this.video = null; this.jendela = null; this.jam = []; this.suara = [];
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
    this.box.hidden = false; document.body.classList.add('bareng'); this.susun(); this.lukis();
  }
  tutup() { if (!this.video) return; this.video = null; this.jendela?.close(); this.diam(); this.box.hidden = true; this.box.replaceChildren(); this.jam = []; document.body.classList.remove('bareng'); }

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
  siapkanBunyi() { this.audio ||= new AudioContext(); if (this.audio.state === 'suspended') this.audio.resume(); }

  // --- Jam bersama, dipakai di halaman dan di panel melayang
  buatJam() {
    const angka = el('p', { className: 'jam-angka', asli: true }), kata = el('p', { className: 'jam-kata', attrs: { role: 'status' } });
    const utama = el('button', { type: 'button', className: 'tombol', onclick: () => this.tekan() });
    const atur = el('button', { type: 'button', className: 'tombol garis', textContent: 'Atur waktu', onclick: () => { form.hidden = false; tombol.hidden = true; isian.value = tulisWaktu(targetPosition(this.playback, this.now())); isian.select(); isian.focus(); } });
    const isian = el('input', { type: 'text', inputMode: 'numeric', autocomplete: 'off', attrs: { 'aria-label': 'Waktu film, misalnya 12:30' }, oninput: () => isian.removeAttribute('aria-invalid') });
    const tombol = el('div', { className: 'aksi' }, utama, atur), selesai = () => { form.hidden = true; tombol.hidden = false; atur.focus(); };
    const form = el('form', { className: 'jam-atur', hidden: true, onsubmit: (e) => { e.preventDefault(); const s = bacaWaktu(isian.value); if (s === null) { isian.setAttribute('aria-invalid', 'true'); return isian.focus(); } this.kirim(false, s); selesai(); }, onkeydown: (e) => { if (e.key === 'Escape') { e.stopPropagation(); selesai(); } } }, isian, el('button', { type: 'submit', className: 'tombol', textContent: 'Pakai' }));
    const akar = el('div', { className: 'jam' }, el('div', { className: 'jam-isi' }, angka, kata), tombol, form);
    const jam = { akar, angka, kata, utama, atur }; this.jam.push(jam); return jam;
  }
  kirim(playing, position) { this.panel().send({ t: 'play', playing, position, at: this.now(), aba: playing, ...(this.video.videoId ? { videoId: this.video.videoId } : {}) }); }
  tekan() { this.siapkanBunyi(); this.kirim(!this.playback.playing, targetPosition(this.playback, this.now())); }
  lukis() {
    if (!this.aktif || !this.playback) return;
    const p = this.playback, sisa = (p.at - this.now()) / 1000, pos = targetPosition(p, this.now()), hitung = p.playing && sisa > 0, baru = p.playing && sisa > -3, boleh = this.panel().mayControl;
    const kata = hitung ? `Siap-siap tekan putar di ${this.layanan}` : baru ? 'Putar sekarang' : p.playing ? 'Filmmu harusnya di waktu ini' : this.oleh ? `${this.oleh} menjeda. Jeda filmmu juga.` : 'Samakan filmmu ke waktu ini, lalu jeda';
    for (const j of this.jam) {
      const angka = hitung ? String(Math.ceil(sisa)) : tulisWaktu(pos); if (j.angka.textContent !== angka) j.angka.textContent = angka; if (j.kata.textContent !== kata) j.kata.textContent = kata;
      const label = p.playing ? 'Jeda bareng' : 'Putar bareng'; if (j.utama.textContent !== label) j.utama.textContent = label;
      j.akar.classList.toggle('hitung', hitung); j.utama.disabled = j.atur.disabled = !boleh; j.utama.title = boleh ? '' : 'Dikunci oleh host';
    }
  }

  // --- Isi halaman
  susun() {
    this.jam = this.jam.filter((j) => j === this.jamKecil); const info = this.infoLayanan, nama = info.name, v = this.video, bisa = 'documentPictureInPicture' in window;
    const buka = el('a', { className: 'tombol', href: v.url, target: '_blank', rel: 'noopener', textContent: `Buka ${nama}`, onclick: () => { this.siapkanBunyi(); if (bisa && !this.jendela) this.layang(); } });
    this.tombolLayang = bisa ? el('button', { type: 'button', className: 'tombol garis', onclick: () => { this.siapkanBunyi(); if (this.jendela) this.jendela.close(); else this.layang(); } }) : null;
    const tombolLogin = info.login ? el('a', { className: 'tombol garis bareng-login', href: info.login, target: '_blank', rel: 'noopener', textContent: `Login ${nama}` }) : null;
    const tombolVideoYt = info.web && !v.videoId && this.pilihVideo ? el('button', { type: 'button', className: 'tombol garis', textContent: 'Putar YouTube di sini', onclick: () => this.pilihVideo() }) : null;
    const galat = el('p', { className: 'galat', attrs: { role: 'alert' } }), isi = el('input', { id: 'film', type: 'text', maxLength: 500, autocomplete: 'off', placeholder: 'Judul atau link', oninput: () => { galat.textContent = ''; } });
    const film = el('form', { className: 'nama-film', onsubmit: (e) => {
      e.preventDefault(); const teks = isi.value.trim(); if (!teks) return isi.focus();
      const hit = resolveVideo(teks); if (!hit && /^https?:|^www\./i.test(teks)) { galat.textContent = 'Link itu tidak menuju video. Tulis judulnya saja juga bisa.'; return; }
      isi.value = ''; this.panel().send(hit ? { t: 'video', url: hit.url, playing: false } : { t: 'video', title: teks });
    } }, el('label', { htmlFor: 'film', textContent: v.title ? 'Ganti film' : 'Film apa yang ditonton?' }), el('div', {}, isi, el('button', { type: 'submit', className: 'tombol garis', textContent: 'Simpan' })), galat);
    const lama = this.box.querySelector('#film'), fokus = lama && lama === document.activeElement; if (lama) isi.value = lama.value;
    this.box.replaceChildren(el('div', { className: 'bareng-isi' },
      el('div', { className: 'bareng-atas' }, el('div', { className: 'bareng-logo' }, logo(v.service, { luas: 5200 })), el('div', {}, el('h1', { textContent: v.title || `Nonton ${nama} bareng`, asli: !!v.title }), el('p', { textContent: bisa ? `${nama} terbuka di tab baru, dan navbar party melayang di atasnya.` : `${nama} terbuka di tab baru. Taruh jendelanya di sebelah jendela ini.` }))),
      el('p', { className: 'aksi' }, buka, ...(bisa ? [this.tombolLayang] : []), ...(tombolVideoYt ? [tombolVideoYt] : []), ...(tombolLogin ? [tombolLogin] : [])),
      this.buatJam().akar,
      el('ol', { className: 'bareng-cara' }, el('li', { textContent: info.account ? `Buka ${nama} dan pilih filmnya. Masuk dengan akunmu sendiri kalau diminta.` : `Buka ${nama} dan pilih videonya, atau tempel link YouTube di bawah agar berputar otomatis di sini.` }), el('li', { textContent: 'Samakan filmmu ke waktu party, lalu jeda.' }), el('li', { textContent: 'Tekan Putar bareng. Begitu hitungannya habis, semua orang menekan putar di filmnya.' })),
      film, el('p', { className: 'bareng-hp', textContent: 'Di HP, paling enak menonton di TV atau laptop dan memakai HP ini untuk partynya.' })));
    if (fokus) isi.focus(); this.tulisLayang();
  }
  tulisLayang() { if (this.tombolLayang) this.tombolLayang.textContent = this.jendela ? 'Kembalikan panel' : 'Layangkan panel'; }

  // --- Navbar + Panel melayang
  /** @param siap jendela yang sudah dibuka lebih dulu, saat tombol Create Party diklik */
  async layang(siap) {
    const w = siap || await bukaJendela(); if (!w || w.closed) return;
    if (!this.aktif) return w.close();
    this.jendela = w; const d = dandani(w); d.title = `${MEREK} · ${this.layanan}`; d.body.replaceChildren(); this.saatMelayang();
    const ikon = el('img', { src: new URL('/assets/ikon.svg', location.origin).href, alt: '', width: 22, height: 22 });
    this.navLink = el('a', { className: 'layang-link', href: this.video.url, target: '_blank', rel: 'noopener', textContent: 'Beranda', title: `Buka ${this.layanan}` });
    const nav = el('header', { className: 'layang-nav' },
      el('div', { className: 'layang-merek', asli: true }, ikon, el('span', { textContent: MEREK }), el('b', { textContent: this.layanan })),
      el('div', { className: 'layang-nav-aksi' }, this.navLink, el('button', { type: 'button', className: 'layang-tutup', textContent: 'Kembalikan', title: `Kembalikan panel ke tab ${MEREK}`, onclick: () => w.close() })),
    );
    this.jamKecil = this.buatJam(); const akar = this.panel().root;
    d.body.append(nav, this.jamKecil.akar, akar); this.panel().pindah();
    // Halaman yang tertutup tab lain memperlambat pewaktunya; jendela melayang tidak.
    w.setInterval(() => this.lukis(), 200);
    this.ganti = el('div', { className: 'sisi-kosong' }, el('p', { textContent: 'Navbar & panel party sedang melayang di atas beranda layanan.' }), el('button', { type: 'button', className: 'tombol garis', textContent: 'Kembalikan ke sini', onclick: () => w.close() })); this.sisi.append(this.ganti);
    w.addEventListener('pagehide', () => { this.jendela = null; this.navLink = null; this.jam = this.jam.filter((j) => j !== this.jamKecil); this.jamKecil = null; this.ganti.remove(); this.sisi.append(akar); this.panel().pindah(); this.tulisLayang(); }, { once: true });
    this.tulisLayang(); this.lukis();
  }
}
