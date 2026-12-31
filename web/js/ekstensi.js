// Sesuaikan urutan panduan pemasangan ekstensi dan aktifkan tombol salin perintah Terminal Mac.
const daftar = document.getElementById('panduan-ekstensi');
const status = document.getElementById('status-ekstensi');
const safari = document.getElementById('pasang-safari');
const chrome = document.getElementById('pasang-chrome');
const perintah = document.getElementById('perintah-safari');
const salinBtn = document.getElementById('salin-safari');
const salinKabar = document.getElementById('salin-kabar');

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

if (salinBtn && perintah) {
  let t;
  salinBtn.addEventListener('click', async () => {
    const teks = perintah.textContent.trim();
    try {
      await navigator.clipboard.writeText(teks);
    } catch {
      const r = document.createRange();
      r.selectNodeContents(perintah);
      const sel = getSelection();
      sel.removeAllRanges();
      sel.addRange(r);
      document.execCommand('copy');
      sel.removeAllRanges();
    }
    salinBtn.textContent = 'Tersalin';
    if (salinKabar) salinKabar.textContent = 'Perintah tersalin. Tempel di Terminal Mac lalu tekan Enter.';
    clearTimeout(t);
    t = setTimeout(() => { salinBtn.textContent = 'Salin perintah'; }, 2200);
  });
}
