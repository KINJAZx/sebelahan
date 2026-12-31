// Sekali klik pada logo: beranda layanan terbuka, dan tombol Create Party Sebelahan melayang di atasnya.
// Setelah Create Party diklik, jendela melayang melebar menjadi navbar + panel party tanpa menutup jendelanya.
import { MEREK } from '/shared/merek.js';
import { logo } from '/shared/logo/logo.js';

export const bisaLayang = 'documentPictureInPicture' in window;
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
export async function bukaJendela({ width = 360, height = 680 } = {}) {
  try {
    const w = await window.documentPictureInPicture.requestWindow({ width, height }), d = dandani(w), p = d.createElement('p');
    p.className = 'layang-tunggu'; p.textContent = 'Menyiapkan party…'; d.body.append(p); return w;
  } catch { return null; }
}

/** Menampilkan tombol Create Party + logo Sebelahan di jendela melayang di atas beranda layanan. */
export function tampilSiap(w, service, { onCreate }) {
  if (!w || w.closed) return;
  const d = dandani(w);
  d.title = `${MEREK} · ${service.name}`;
  const buat = (tag, props = {}, ...kids) => {
    const e = Object.assign(d.createElement(tag), props);
    e.append(...kids.filter((k) => k != null));
    return e;
  };
  const merek = buat('div', { className: 'layang-merek', translate: false },
    buat('img', { src: aset('/assets/ikon.svg'), alt: '', width: 26, height: 26 }),
    buat('span', { textContent: MEREK }),
  );
  const logoLayanan = logo(service.id, { luas: 1600, akar: aset('/shared/logo/') });
  const lencana = buat('span', { className: 'layang-provider' }, logoLayanan);
  const galat = buat('p', { className: 'galat' }); galat.setAttribute('role', 'alert');
  const tombol = buat('button', { type: 'button', className: 'tombol layang-buat', textContent: 'Create Party' });
  tombol.addEventListener('click', async () => {
    if (tombol.disabled) return;
    // Perbesar jendela melayang di dalam gesture klik agar siap menampung navbar & panel party.
    try { w.resizeTo(360, 680); } catch { /* batas ukuran browser */ }
    tombol.disabled = true; tombol.textContent = 'Menyiapkan party…'; galat.textContent = '';
    const err = await onCreate(w);
    if (err && !w.closed) { tombol.disabled = false; tombol.textContent = 'Create Party'; galat.textContent = err; }
  });
  const tautan = buat('div', { className: 'layang-bantu' },
    ...(service.login ? [buat('a', { href: service.login, target: '_blank', rel: 'noopener', textContent: `Login ${service.name}` })] : []),
    buat('a', { href: service.home, target: '_blank', rel: 'noopener', textContent: `Buka beranda ${service.name}` }),
  );
  const isi = buat('div', { className: 'layang-siap' },
    buat('div', { className: 'layang-siap-atas' }, merek, lencana),
    buat('h1', { textContent: `Beranda ${service.name}` }),
    buat('p', {
      textContent: service.account
        ? `Masuk dulu ke akun ${service.name} jika belum login, pilih tontonanmu, lalu klik Create Party.`
        : `Pilih video di beranda ${service.name}, lalu klik Create Party untuk memunculkan navbar party.`,
    }),
    tombol, galat, tautan,
  );
  d.body.replaceChildren(isi);
}

/** Membuka jendela melayang ringkas berisi logo Sebelahan + tombol Create Party. */
export async function bukaSiap(service, { onCreate }) {
  const w = await bukaJendela({ width: 340, height: 310 });
  if (w && !w.closed) tampilSiap(w, service, { onCreate });
  return w;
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
