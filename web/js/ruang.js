import { MEREK } from '/shared/merek.js';
import { el } from './api.js';
import { Bareng } from './bareng.js';
import { titipan } from './langsung.js';
import { PilihVideo } from './pilih-video.js';
import { createYouTube, siapkanYouTube } from './youtube.js';
import { Controller } from '/shared/controller.js';
import { Panel } from '/shared/panel/panel.js';
import { icon } from '/shared/panel/icons.js';
import { serviceById } from '/shared/services.js';

const id = location.pathname.split('/').at(-1), here = `/room/${id}`;
const modeSamping = new URLSearchParams(location.search).get('sidebar') === '1';
const slot = document.getElementById('pemutar'), pesan = document.getElementById('pesan'), main = document.getElementById('main');
let panel, control, player = null, videoId = null, turn = 0, pulih = 0;
const akar = document.getElementById('panel'); // bisa sedang berada di jendela melayang
const bareng = new Bareng({ box: document.getElementById('bareng'), sisi: document.querySelector('.sisi'), panel: () => panel, saatMelayang: () => sisi(true), modeSamping });
const pilihan = new PilihVideo({ box: document.getElementById('pilihan'), boleh: () => panel.mayControl, kembali: () => { pilihan.tutup(); alat(); },
  pilih: ({ url, judul }) => { if (sekarang?.videoId && url.endsWith(`=${sekarang.videoId}`)) return pilihan.kembali(); panel.send({ t: 'video', url, title: judul }); } });
let sekarang = null, belumDibaca = 0, lastPanelAt = 0;
for (const ev of ['pointerdown', 'keydown', 'input', 'focusin']) akar.addEventListener(ev, () => { lastPanelAt = Date.now(); }, true);

// Panel party bisa ditutup supaya filmnya memakai seluruh layar. Pesan yang masuk selama itu dihitung di tombolnya.
const angka = el('b', { hidden: true }), tombolSisi = el('button', { type: 'button', className: 'buka-sisi', onclick: () => { sisi(true); panel.tutupBtn.focus(); } }, icon('chat'), el('span', { textContent: 'Buka panel' }), angka);
const tombolGanti = el('button', { type: 'button', className: 'ganti-video', title: 'Ganti video', attrs: { 'aria-label': 'Ganti video' }, onclick: () => { pilihan.tampil({ bisaKembali: true }); alat(); } }, icon('video'));
function hitung(n) { belumDibaca = n; angka.hidden = !n; angka.textContent = n > 99 ? '99+' : n; const t = n ? `Buka panel, ${n} pesan baru` : 'Buka panel'; tombolSisi.title = t; tombolSisi.setAttribute('aria-label', t); }
function sisi(buka) { document.body.classList.toggle('tanpa-sisi', !buka); hitung(0); alat(); if (buka) panel?.pindah(); }
function alat() { tombolSisi.hidden = !document.body.classList.contains('tanpa-sisi'); tombolGanti.hidden = pilihan.aktif || !sekarang?.videoId || !serviceById(sekarang.service)?.web || !panel?.mayControl; }

const say = (...kids) => { pesan.replaceChildren(...kids); pesan.hidden = !kids.length; };
const errors = { 100: 'Video ini sudah dihapus atau dijadikan privat.', 101: 'Pemiliknya hanya mengizinkan video ini diputar di YouTube.', 150: 'Pemiliknya hanya mengizinkan video ini diputar di YouTube.' };

// Video yang dihapus atau dilarang tidak akan berubah. Galat lain sering hanya sesaat, jadi beri jalan untuk mengulang.
function fail(code, video) {
  const other = el('button', { className: errors[code] ? 'tombol' : 'tombol garis', type: 'button', textContent: 'Nonton di situs YouTube', onclick: () => { lepas(); bareng.tampil(video); } });
  if (code === 100) return say(el('p', { textContent: errors[code] }), el('button', { type: 'button', className: 'tombol', textContent: 'Pilih video lain', onclick: () => { pilihan.tampil({ bisaKembali: true }); alat(); } }));
  if (errors[code]) return say(el('p', { textContent: errors[code] }), other);
  // Sekali per menit, muat ulang pemutarnya diam-diam. Posisinya disusulkan dari server.
  if (Date.now() - pulih > 60_000) { pulih = Date.now(); videoId = null; return setVideo(video); }
  say(el('p', { textContent: 'YouTube gagal memutar video ini.' }), el('button', { className: 'tombol', type: 'button', textContent: 'Coba lagi', onclick: () => { videoId = null; setVideo(video); } }), other);
}
function lepas() { control.detach(); player?.destroy(); player = null; videoId = null; turn++; main.hidden = true; say(); }
async function setVideo(video) {
  sekarang = video;
  if (serviceById(video.service)?.web && !video.videoId) { // party YouTube yang videonya belum dipilih
    bareng.tutup(); if (pilihan.aktif) return; lepas(); pilihan.tampil(); siapkanYouTube().catch(() => {}); return sisi(false);
  }
  if (pilihan.aktif) { pilihan.tutup(); if (!player && !bareng.aktif) sisi(true); } alat();
  if (!serviceById(video.service)?.web) {
    lepas(); bareng.tampil(video); const w = titipan.jendela; titipan.jendela = null; if (w) { bareng.siapkanBunyi(); bareng.layang(w); } return;
  }
  if (bareng.video?.videoId === video.videoId) return; // sudah memilih menonton di situs YouTube
  bareng.tutup();
  if (videoId === video.videoId) return;
  videoId = video.videoId; const mine = ++turn;
  control.detach(); player?.destroy(); player = null; say();
  try {
    const next = await createYouTube(slot, video.videoId, { onError: (code) => mine === turn && fail(code, video) });
    if (mine !== turn) return next.destroy();
    player = next; control.attach(player, video.videoId);
    const title = player.player.getVideoData?.()?.title;
    if (title && !video.title && panel.mayControl) panel.send({ t: 'video', url: video.url, title });
  } catch { videoId = null; say(el('p', { textContent: 'YouTube tidak termuat. Periksa koneksi atau pemblokir iklanmu.' }), el('button', { className: 'tombol', type: 'button', textContent: 'Coba lagi', onclick: () => setVideo(video) })); }
}

// Pemutar di ruang ini ikut menunggu bila ada yang memulai lewat hitung mundur.
let tunggu;
function atur(playback, opsi) {
  clearTimeout(tunggu); const sisa = playback.playing ? playback.at - panel.conn.serverNow() : 0;
  if (sisa > 300) { control.setPlayback({ ...playback, playing: false }, { ...opsi, force: true }); tunggu = setTimeout(() => control.setPlayback(playback, { force: true }), sisa); } else control.setPlayback(playback, opsi);
}
const judul = (t) => { document.title = `${t || 'Party nonton'} | ${MEREK}`; };
let jagaSamping = null;
function pantauSamping() {
  clearInterval(jagaSamping);
  if (modeSamping || !titipan.samping) return;
  jagaSamping = setInterval(() => {
    if (!titipan.samping || titipan.samping.closed) {
      clearInterval(jagaSamping); jagaSamping = null; titipan.samping = null;
      if (!panel || panel.ended) start();
    }
  }, 200);
}
function start() {
  clearInterval(jagaSamping); jagaSamping = null;
  document.body.classList.remove('usai'); clearTimeout(tunggu); bareng.tutup(); control?.destroy(); player?.destroy(); player = null; videoId = null; turn++;
  panel = new Panel({ root: akar, server: location.origin, openLogin: () => location.assign(`/sign-in?next=${here}`), tutup: modeSamping ? null : () => { sisi(false); tombolSisi.focus(); } });
  control = new Controller({ send: (m) => panel.send(m), serverNow: () => panel.conn.serverNow(), mayControl: () => panel.mayControl, allowUserAction: () => !akar.contains(document.activeElement) && Date.now() - lastPanelAt > 800, onBlocked: (on) => { main.hidden = !on; }, onDenied: () => panel.tell('Kontrol putar dikunci oleh host.') });
  if (!modeSamping && titipan.samping && !titipan.samping.closed) {
    panel.ended = true; panel.endReason = 'samping'; document.body.classList.add('usai');
    panel.showCover('Sidebar party terbuka di jendela samping', 'Tutup jendela samping atau tekan tombol di bawah untuk kembali ke tab ini.', 'Pindah ke sini', () => { titipan.samping?.close(); titipan.samping = null; start(); });
    pantauSamping();
    return;
  }
  panel.on('joined', (d) => { control.resetReports(); atur(d.playback, { force: true }); bareng.setPlayback(d.playback); judul(d.video.title); setVideo(d.video); })
    .on('playback', (d) => { atur(d.playback, d); bareng.setPlayback(d.playback, d); })
    .on('video', (d) => { atur(d.playback, { force: true }); bareng.setPlayback(d.playback); judul(d.video.title); setVideo(d.video); })
    .on('title', (title) => { judul(title); if (bareng.aktif) bareng.tampil({ ...bareng.video, title }); })
    .on('chat', () => { if (document.body.classList.contains('tanpa-sisi')) hitung(belumDibaca + 1); })
    .on('lock', () => { pilihan.izin(); alat(); }).on('host', () => { pilihan.izin(); alat(); })
    .on('ended', (reason) => { titipan.jendela?.close(); titipan.jendela = null; pilihan.tutup(); sisi(true); document.body.classList.add('usai'); clearTimeout(tunggu); bareng.tutup(); control.destroy(); player?.destroy(); player = null; main.hidden = true; if (reason === 'replaced' && titipan.samping) pantauSamping(); })
    .on('retry', start);
  panel.start({ t: 'join', room: id });
}
main.addEventListener('click', () => { control.unblock(); panel?.playAll?.(); });

const full = el('button', { type: 'button', className: 'penuh', title: 'Layar penuh', attrs: { 'aria-label': 'Layar penuh' }, onclick: () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()) }, icon('full'));
document.getElementById('alat').append(tombolSisi, tombolGanti, ...(document.fullscreenEnabled ? [full] : [])); hitung(0); alat();
start();
