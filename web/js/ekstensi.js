// Sesuaikan urutan panduan pemasangan ekstensi dan aktifkan tombol salin perintah Terminal Mac.
const daftar = document.getElementById('panduan-ekstensi');
const status = document.getElementById('status-ekstensi');
const safari = document.getElementById('pasang-safari');
const chrome = document.getElementById('pasang-chrome');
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

for (const btn of document.querySelectorAll('[data-salin]')) {
  let t;
  const labelAwal = btn.textContent;
  btn.addEventListener('click', async () => {
    const target = document.getElementById(btn.dataset.salin);
    if (!target) return;
    const teks = target.textContent.trim();
    try {
      await navigator.clipboard.writeText(teks);
    } catch {
      const r = document.createRange();
      r.selectNodeContents(target);
      const sel = getSelection();
      sel.removeAllRanges();
      sel.addRange(r);
      document.execCommand('copy');
      sel.removeAllRanges();
    }
    btn.textContent = 'Tersalin';
    if (salinKabar) salinKabar.textContent = 'Perintah tersalin. Tempel di Terminal Mac lalu tekan Enter.';
    clearTimeout(t);
    t = setTimeout(() => { btn.textContent = labelAwal; }, 2200);
  });
}
