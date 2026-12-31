// Sekali klik pada logo:
// - Chrome/Edge komputer: tab layanan terbuka + sidebar party melayang (Document PiP) di atasnya.
// - Safari/Firefox komputer (tanpa Document PiP): jendela layanan dibuka di sisi kiri + sidebar Sebelahan (376 px) berdampingan di sisi kanan tanpa saling menutupi.
export const bisaLayang = 'documentPictureInPicture' in window;
export const bisaSamping = () => !bisaLayang && Math.max(window.screen?.availWidth || 0, window.innerWidth || 0) >= 900;
export const titipan = { jendela: null };

const aset = (p) => new URL(p, location.origin).href;

export function dandani(w) {
  const d = w.document; if (d.body.classList.contains('layang')) return d;
  d.documentElement.lang = document.documentElement.lang; d.title = document.title; d.body.className = 'layang';
  for (const l of document.querySelectorAll('link[rel=stylesheet]')) {
    const salin = l.cloneNode(); salin.href = l.href; d.head.append(salin);
  }
  return d;
}

/** Harus dipanggil langsung saat diklik. Hasilnya null bila browser menolak. */
export async function bukaJendela() {
  try {
    const w = await window.documentPictureInPicture.requestWindow({ width: 360, height: 680 }), d = dandani(w), p = d.createElement('p');
    p.className = 'layang-tunggu'; p.textContent = 'Menyiapkan party…'; d.body.append(p); return w;
  } catch { return null; }
}

function ukuranSamping() {
  const lebarSisi = 376;
  const sw = Math.max(window.screen?.availWidth || 0, window.innerWidth || 1280);
  const sh = Math.max(window.screen?.availHeight || 0, window.innerHeight || 760);
  const ox = window.screen?.availLeft || 0;
  const oy = window.screen?.availTop || 0;
  const lebarFilm = Math.max(600, sw - lebarSisi);
  return { lebarSisi, lebarFilm, sh, ox, oy };
}

/** Membuka jendela sidebar ramping (376 px) di sisi kanan layar. */
export function bukaSamping(alamat = 'about:blank') {
  const { lebarSisi, lebarFilm, sh, ox, oy } = ukuranSamping();
  let w = null;
  try {
    w = window.open(alamat, 'sebelahan-sidebar', `popup=yes,width=${lebarSisi},height=${sh},left=${ox + lebarFilm},top=${oy},resizable=yes,scrollbars=no`);
  } catch { return null; }
  if (w && alamat === 'about:blank') {
    try {
      const d = dandani(w), p = d.createElement('p');
      d.title = 'Sebelahan'; p.className = 'layang-tunggu'; p.textContent = 'Menyiapkan sidebar party…';
      d.body.replaceChildren(p);
    } catch { /* abaikan bila browser membatasi about:blank */ }
  }
  return w;
}

/** Membuka jendela layanan di sisi kiri (width = layar - 376 px) + jendela sidebar Sebelahan di kanan (376 px) agar tidak saling menutupi di Safari/Firefox. */
export function bukaBerdua(filmUrl, sidebarUrl = 'about:blank') {
  const { lebarFilm, sh, ox, oy } = ukuranSamping();
  let film = null;
  try {
    film = window.open(filmUrl, 'sebelahan-film', `popup=yes,width=${lebarFilm},height=${sh},left=${ox},top=${oy},resizable=yes,scrollbars=yes`);
  } catch { film = null; }
  const samping = bukaSamping(sidebarUrl);
  return { film, samping };
}

export async function masukRuang(id, jendela) {
  const alamat = `/room/${id}`; let baru = null;
  try { const r = await fetch(alamat); if (r.ok && !r.redirected) baru = new DOMParser().parseFromString(await r.text(), 'text/html'); } catch { /* pindah halaman seperti biasa */ }
  const main = baru?.querySelector('main'); if (!main) { jendela?.close(); return location.assign(alamat); }
  const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = aset('/shared/panel/panel.css');
  await new Promise((ok) => { css.onload = css.onerror = ok; document.head.append(css); });
  document.querySelector('main').replaceWith(main); document.querySelector('.bawah')?.remove(); document.body.classList.add('ruang'); scrollTo(0, 0);
  history.pushState(null, '', alamat); addEventListener('popstate', () => location.reload());
  if (jendela && !jendela.closed) {
    const salin = css.cloneNode(); salin.href = css.href;
    jendela.document.head.append(salin);
    titipan.jendela = jendela;
  }
  await import('/js/ruang.js');
}
