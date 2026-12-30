// Beranda YouTube di dalam ruang party: pilih video, langsung diputar untuk semua orang.
import { el, get } from './api.js';
import { resolveVideo } from '/shared/services.js';

const JENIS = [['', 'Semua'], ['hiburan', 'Hiburan'], ['film', 'Film'], ['anime', 'Anime dan animasi'], ['game', 'Game'], ['musik', 'Musik'], ['pengetahuan', 'Pengetahuan'], ['masak', 'Masak'], ['olahraga', 'Olahraga'], ['berita', 'Berita']];
const SATUAN = [['year', 31_536e6], ['month', 2_592e6], ['week', 6048e5], ['day', 864e5], ['hour', 36e5], ['minute', 6e4]], SEKALI = 24;
const lalu = new Intl.RelativeTimeFormat('id', { numeric: 'auto' }), ringkas = new Intl.NumberFormat('id', { notation: 'compact', maximumFractionDigits: 1 });
const kapan = (t) => { const d = Date.now() - t, [s, ms] = SATUAN.find(([, x]) => d >= x) || SATUAN.at(-1); return lalu.format(-Math.max(1, Math.floor(d / ms)), s); };

export class PilihVideo {
  /** @param pilih({url, judul})  @param boleh() apakah pengguna ini memegang kendali  @param kembali() ke video yang sedang diputar */
  constructor({ box, pilih, boleh, kembali }) { Object.assign(this, { box, pilih, boleh, kembali }); this.jenis = ''; this.video = null; this.nomor = 0; }
  get aktif() { return !this.box.hidden; }

  tampil({ bisaKembali = false } = {}) {
    if (!this.isi) this.susun(); this.pulang.hidden = !bisaKembali; this.box.hidden = false; document.body.classList.add('pilih-video'); this.izin(); if (!this.video) this.muat();
  }
  tutup() { this.box.hidden = true; document.body.classList.remove('pilih-video'); }
  izin() { if (!this.isi) return; const ya = this.boleh(); this.larangan.hidden = ya; for (const b of this.isi.querySelectorAll('.video')) b.disabled = !ya; }

  susun() {
    this.pulang = el('button', { type: 'button', className: 'tombol garis kecil', textContent: 'Kembali ke video', onclick: () => this.kembali() });
    this.kotak = el('input', { type: 'search', id: 'cari-video', placeholder: 'Cari video', autocomplete: 'off', maxLength: 200, enterKeyHint: 'search', attrs: { 'aria-label': 'Cari video' }, oninput: () => { if (!this.kotak.value.trim() && this.kata) this.cari(''); } });
    this.tombolJenis = JENIS.map(([k, n]) => el('button', { type: 'button', textContent: n, attrs: { 'aria-pressed': String(k === '') }, onclick: () => { this.jenis = k; this.kotak.value = ''; this.cari(''); } }));
    this.larangan = el('p', { className: 'pilih-info', textContent: 'Host yang memilih videonya. Kamu bisa melihat-lihat dulu.', hidden: true }); this.kabar = el('p', { className: 'pilih-info', attrs: { role: 'status' } });
    this.isi = el('ul', { className: 'daftar-video' }); this.lagi = el('button', { type: 'button', className: 'tombol garis', textContent: 'Tampilkan lagi', hidden: true, onclick: () => this.tambah() });
    this.box.replaceChildren(el('div', { className: 'pilih-kepala' }, el('h1', { textContent: 'Mau nonton apa?' }), this.pulang,
      el('form', { attrs: { role: 'search' }, onsubmit: (e) => { e.preventDefault(); this.cari(this.kotak.value.trim()); } }, this.kotak, el('button', { type: 'submit', className: 'tombol', textContent: 'Cari' }))),
    el('div', { className: 'pilih-jenis', attrs: { role: 'group', 'aria-label': 'Jenis video' } }, ...this.tombolJenis), this.larangan, this.kabar, this.isi, this.lagi);
  }

  async muat() {
    this.kabar.replaceChildren(); this.lagi.hidden = true; this.isi.replaceChildren(...Array.from({ length: 12 }, () => el('li', { className: 'kerangka', attrs: { 'aria-hidden': 'true' } }, el('i'), el('b'), el('b'))));
    const r = await get('/api/youtube'); if (r.status === 200 && r.video.length) { this.video = r.video; return this.kata ? this.cari(this.kata) : this.saring(); }
    this.isi.replaceChildren(); this.kabar.replaceChildren('Daftar videonya gagal dimuat. ', el('button', { type: 'button', textContent: 'Coba lagi', onclick: () => this.muat() }));
  }
  saring() { this.gambar(this.video.filter((v) => !this.jenis || v.jenis === this.jenis)); }

  async cari(kata) {
    const link = kata && resolveVideo(kata); if (link) { if (!this.boleh()) return; this.kotak.value = ''; return this.pilih({ url: link.url }); }
    this.kata = kata; const nomor = ++this.nomor; if (kata) this.jenis = null; else this.jenis ||= '';
    this.tombolJenis.forEach((b, i) => b.setAttribute('aria-pressed', String(JENIS[i][0] === this.jenis)));
    if (!this.video) return; if (!kata) { this.kabar.replaceChildren(); return this.saring(); }
    this.kabar.textContent = 'Mencari…'; const r = await get(`/api/youtube?q=${encodeURIComponent(kata)}`); if (nomor !== this.nomor) return;
    if (r.status === 200 && r.video) { this.kabar.textContent = r.video.length ? '' : `Tidak ada video untuk “${kata}”.`; return this.gambar(r.video); }
    // Tanpa pencarian penuh: saring yang ada di beranda, lalu tawarkan mencari di YouTube.
    const potong = kata.toLowerCase().split(/\s+/), ada = this.video.filter((v) => { const t = `${v.judul} ${v.kanal}`.toLowerCase(); return potong.every((p) => t.includes(p)); });
    this.gambar(ada); this.kabar.replaceChildren(ada.length ? `${ada.length} video di beranda ini. ` : `“${kata}” tidak ada di beranda ini. `, el('a', { href: `https://www.youtube.com/results?search_query=${encodeURIComponent(kata)}`, target: '_blank', rel: 'noopener', textContent: 'Cari di YouTube' }), ', lalu tempel link videonya di kotak pencarian.');
  }

  gambar(daftar) { this.sisa = daftar.slice(); this.isi.replaceChildren(); this.box.scrollTop = 0; this.tambah(); }
  tambah() {
    this.isi.append(...this.sisa.splice(0, SEKALI).map((v) => el('li', {}, el('button', { type: 'button', className: 'video', disabled: !this.boleh(), onclick: () => this.pilih({ url: `https://www.youtube.com/watch?v=${v.id}`, judul: v.judul }) },
      el('img', { src: `https://i.ytimg.com/vi/${v.id}/mqdefault.jpg`, alt: '', width: 320, height: 180, loading: 'lazy', decoding: 'async' }), el('b', { textContent: v.judul, asli: true }), el('span', {}, el('span', { textContent: v.kanal, asli: true }), el('span', { textContent: [v.lihat ? `${ringkas.format(v.lihat)} ditonton` : '', v.waktu ? kapan(v.waktu) : ''].filter(Boolean).join(', ') }))))));
    this.lagi.hidden = !this.sisa.length;
  }
}
