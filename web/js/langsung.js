// Sekali klik pada logo: tab layanan terbuka, panel party langsung melayang di atasnya, dan halaman ini menjadi ruang partynya.
// Jendela melayang ikut tertutup bila halamannya berpindah, jadi isinya diganti di tempat.
export const bisaLayang = 'documentPictureInPicture' in window;
export const titipan = { jendela: null };

export function dandani(w) {
  const d = w.document; if (d.body.classList.contains('layang')) return d;
  d.documentElement.lang = document.documentElement.lang; d.title = document.title; d.body.className = 'layang';
  for (const l of document.querySelectorAll('link[rel=stylesheet]')) d.head.append(l.cloneNode()); return d;
}
/** Harus dipanggil langsung saat diklik. Hasilnya null bila browser menolak. */
export async function bukaJendela() {
  try {
    const w = await window.documentPictureInPicture.requestWindow({ width: 360, height: 680 }), d = dandani(w), p = d.createElement('p');
    p.className = 'layang-tunggu'; p.textContent = 'Menyiapkan party…'; d.body.append(p); return w;
  } catch { return null; }
}
export async function masukRuang(id, jendela) {
  const alamat = `/room/${id}`; let baru = null;
  try { const r = await fetch(alamat); if (r.ok && !r.redirected) baru = new DOMParser().parseFromString(await r.text(), 'text/html'); } catch { /* pindah halaman seperti biasa */ }
  const main = baru?.querySelector('main'); if (!main) { jendela?.close(); return location.assign(alamat); }
  const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = '/shared/panel/panel.css';
  await new Promise((ok) => { css.onload = css.onerror = ok; document.head.append(css); });
  document.querySelector('main').replaceWith(main); document.querySelector('.bawah')?.remove(); document.body.classList.add('ruang'); scrollTo(0, 0);
  history.pushState(null, '', alamat); addEventListener('popstate', () => location.reload());
  if (jendela && !jendela.closed) { jendela.document.head.append(css.cloneNode()); titipan.jendela = jendela; }
  await import('/js/ruang.js');
}
