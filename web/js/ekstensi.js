// Sesuaikan urutan panduan pemasangan ekstensi sesuai browser yang sedang dipakai pengunjung.
const daftar = document.getElementById('panduan-ekstensi');
const status = document.getElementById('status-ekstensi');
const safari = document.getElementById('pasang-safari');
const chrome = document.getElementById('pasang-chrome');

const ua = navigator.userAgent;
const pakaiSafari = /Safari/i.test(ua) && !/Chrome|Chromium|Edg|OPR|Brave|Firefox/i.test(ua);
if (!pakaiSafari && daftar && safari && chrome) {
  daftar.insertBefore(chrome, safari);
}

const cek = () => {
  if (status) status.hidden = !document.documentElement.dataset.sebelahanExt;
};
cek();
setTimeout(cek, 300);
