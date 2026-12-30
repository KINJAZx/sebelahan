// Film pendek buatan sendiri, digambar di kanvas: tiga adegan yang bersambung dan berulang.
// Semua gerak hanya bergantung pada detik ke-t, jadi dua layar pada detik yang sama selalu bergambar sama.
export const W = 1600, H = 600, LONG = 42, PER = 14;
export const ADEGAN = ['Kejar-kejaran', 'Rumah di ujung jalan', 'Peron tiga'];

const mod = (a, n) => ((a % n) + n) % n;
const noise = (i) => { const x = Math.sin(i * 127.1) * 43758.5453; return x - Math.floor(x); };
const halus = (x) => { const v = Math.min(1, Math.max(0, x)); return v * v * (3 - 2 * v); };

function kuas(c) {
  const isi = (warna, d) => { c.fillStyle = warna; if (typeof d === 'string') c.fill(new Path2D(d)); else { c.beginPath(); d(); c.fill(); } };
  return {
    isi, kotak: (warna, x, y, w, h) => { c.fillStyle = warna; c.fillRect(x, y, w, h); },
    bulat: (warna, x, y, r) => isi(warna, () => c.arc(x, y, r, 0, 7)),
    garis: (warna, w, d) => { c.strokeStyle = warna; c.lineWidth = w; c.lineCap = c.lineJoin = 'round'; c.stroke(new Path2D(d)); },
    di: (x, y, fn, s = 1, r = 0) => { c.save(); c.translate(x, y); if (r) c.rotate(r); c.scale(s, s); fn(); c.restore(); },
  };
}

// --- Dua motor kejar-kejaran di jalan pesisir, matahari hampir tenggelam
function motor(k, t, badan, baju, helm, lari) {
  const loncat = Math.sin(t * 11 + lari) * 2.5;
  for (const x of [-74, 78]) { k.bulat('#2A0A22', x, 0, 37); k.bulat('#F7A072', x, 0, 21); k.bulat('#2A0A22', x, 0, 8); k.di(x, 0, () => k.kotak('#2A0A22', -21, -3, 42, 6), 1, t * 9 + lari); }
  k.di(0, loncat, () => {
    k.garis('#2A0A22', 11, 'M-74 0-26-30 40-34M78 0 50-84 36-92');
    k.isi(badan, 'M-108-56c28-10 60-8 82 4l26 6 34-30c12-6 24-2 26 10l-8 34c-2 14-14 20-30 20h-62c-14 0-22-8-26-20z');
    k.isi('#2A0A22', 'M-96-64c24-8 56-6 74 4l-4 10c-22-4-46-4-70 0z'); k.isi('#FFE0A3', 'M52-74l20 4-4 18-18-4z');
    k.garis('#2A0A22', 22, 'M-22-60 14-40 6-2'); k.isi('#2A0A22', 'M-4-8h30c6 0 8 10 0 12H-6z');
    k.isi(baju, 'M-54-62c-6-40 4-74 34-86 20-6 36 6 34 26l-14 34c-4 16-10 24-24 28z'); k.garis(baju, 19, 'M-2-130 24-96 44-92');
    k.isi(helm, 'M-16-158c-6-26 10-46 34-46s38 18 36 40l-4 14c-20 8-46 6-62-2z'); k.isi('#2A0A22', 'M22-184c14-4 28 2 32 14l-2 12H24c-6-8-6-20-2-26z');
    k.isi(baju, `M-48-140c-20-6-40-${4 + Math.sin(t * 8 + lari) * 7}-62-2 8 4 8 10 2 14 24 4 44 6 62 2z`);
  });
}
function kejar(c, t) {
  const k = kuas(c);
  k.kotak('#FF7A59', 0, 0, W, H); k.kotak('#FF9466', 0, 150, W, 90); k.kotak('#FFB27A', 0, 240, W, 90);
  k.bulat('#FFE0A3', 800, 300, 176);
  for (let i = 0; i < 5; i++) { const x = mod(i * 420 - t * 7, 2100) - 250, y = 60 + noise(i) * 130; k.isi('#FFC9A0', `M${x} ${y}h190a17 17 0 0 0 0-34h-36a34 34 0 0 0-64-10 26 26 0 0 0-44 10h-46a17 17 0 0 0 0 34z`); }
  k.kotak('#C23B5E', 0, 330, W, 80); for (let i = 0; i < 7; i++) k.kotak('#FFE0A3', 800 - 150 + i * 13 + Math.sin(t * 2 + i) * 9, 338 + i * 10, 300 - i * 26, 4);
  // Bukit dan kota di seberang teluk
  c.save(); c.translate(-mod(t * 26, 900), 0); for (let o = 0; o < 3; o++) k.isi('#8E2750', `M${o * 900} 420v-70l90-46 80 30 120-86 110 74 90-34 130 54 100-66 90 52 90-20v112z`); c.restore();
  c.save(); c.translate(-mod(t * 90, 1200), 0);
  for (let o = 0; o < 3; o++) for (let i = 0; i < 12; i++) { const x = o * 1200 + i * 100, h = 40 + noise(i + 3) * 92, w = 62 + noise(i) * 32; k.kotak('#5A1540', x, 424 - h, w, h); for (let j = 0; j < 3; j++) if (noise(i * 7 + j) > 0.4) k.kotak('#FFB27A', x + 12 + j * 18, 440 - h, 9, 13); }
  c.restore();
  k.kotak('#3B0D30', 0, 420, W, 180); k.kotak('#5A1540', 0, 420, W, 16);
  for (let i = 0; i < 10; i++) k.kotak('#FFE0A3', mod(i * 200 - t * 620, 2000) - 200, 528, 110, 9);
  // Pembatas jalan yang melintas cepat
  for (let i = 0; i < 6; i++) { const x = mod(i * 360 - t * 620, 2160) - 240; k.kotak('#FFB27A', x, 392, 14, 42); k.kotak('#FFB27A', x - 180, 398, 360, 9); }
  const dekat = Math.sin(t * 0.55) * 90;
  k.di(1130 - dekat * 0.5, 502, () => motor(k, t, '#F5F7FC', '#FFE0A3', '#FF7A59', 0), 1.3, -0.02 + Math.sin(t * 1.7) * 0.02);
  k.di(480 + dekat, 514, () => motor(k, t, '#C23B5E', '#2F7F8F', '#F5F7FC', 2), 1.45, -0.05 + Math.sin(t * 1.3 + 1) * 0.02);
  for (let i = 0; i < 9; i++) { const x = mod(i * 260 - t * 1400, 2400) - 400; k.kotak('#7A1F4C', x, 466 + noise(i) * 110, 150, 4); }
}

// --- Rumah tua di malam hujan, seseorang mendekat dengan lentera
function rumah(c, t) {
  const k = kuas(c), kilat = Math.max(0, 1 - mod(t - 3, 6.5) * 3) > 0 && mod(t, 0.12) < 0.09 && mod(t - 3, 6.5) < 0.34;
  k.kotak(kilat ? '#8FB6C9' : '#12343F', 0, 0, W, H); k.kotak(kilat ? '#A9CBD8' : '#1A4754', 0, 210, W, 160);
  k.bulat(kilat ? '#DCEBF0' : '#CFE3DA', 1290, 128, 62); k.bulat(kilat ? '#8FB6C9' : '#12343F', 1264, 112, 54);
  if (kilat) k.isi('#F5F7FC', 'M420 0l-46 120h40l-60 130 120-160h-44l60-90z');
  for (let i = 0; i < 6; i++) { const x = mod(i * 330 - t * 16, 2000) - 200, y = 40 + noise(i + 9) * 90; k.isi(kilat ? '#6E99AD' : '#0D2832', `M${x} ${y}h230a24 24 0 0 0 0-48h-40a46 46 0 0 0-84-14 36 36 0 0 0-60 14h-46a24 24 0 0 0 0 48z`); }
  k.isi('#0A2029', 'M0 392c180-60 320-20 520-46s420-60 640-16 300 20 440-10v280H0z');
  // Rumah: atap, menara, dinding, jendela
  const D = '#07161C', KU = '#FFC65C';
  k.isi(D, 'M560 462V262h-40l130-104 70 54V96h-18l66-70 66 70h-18v104l72-56 150 118h-40v200z');
  k.kotak('#0F2A34', 584, 262, 24, 200); k.kotak('#0F2A34', 900, 262, 24, 200);
  const nyala = noise(Math.floor(t * 9)) > 0.12;
  const jendela = (x, y, w, h, on = true) => { k.kotak(on ? KU : '#1A4754', x, y, w, h); k.kotak(D, x + w / 2 - 3, y, 6, h); k.kotak(D, x, y + h * 0.45, w, 6); };
  jendela(630, 288, 62, 78); jendela(836, 288, 62, 78, nyala); jendela(744, 118, 44, 56, mod(t, 5) > 1.2); jendela(630, 396, 62, 50, false); jendela(836, 396, 62, 50);
  k.kotak('#FFE3A3', 734, 366, 64, 96); k.kotak(D, 734, 366, 64 - (halus((mod(t, PER) - 7) / 4) - halus((mod(t, PER) - 12.5) / 1.5)) * 46, 96); k.isi(D, 'M690 366 766 316l76 50z');
  const bayang = mod(t, 5) > 1.2 ? 744 + halus((mod(t, 5) - 1.2) / 3) * 34 : -99; if (bayang > 0) { c.save(); c.beginPath(); c.rect(744, 118, 44, 56); c.clip(); k.bulat(D, bayang, 146, 11); k.kotak(D, bayang - 13, 156, 26, 22); c.restore(); }
  k.isi('#143B47', 'M0 470c260-34 520-14 800-14s560-20 800 10v134H0z'); k.isi('#1F5563', 'M742 462h50c30 50 130 90 260 138H620c70-50 110-90 122-138z');
  // Pohon meranggas yang bergoyang
  const goyang = Math.sin(t * 1.4) * 0.022;
  k.di(230, 540, () => k.garis('#050F14', 20, 'M0 0c10-80-4-150 8-236'), 1.18, goyang); k.di(230, 540, () => k.garis('#050F14', 11, 'M6-140c40-30 72-44 96-96M4-172c-40-26-70-34-100-92M8-226c8-40 34-64 60-92M8-230c-14-34-34-52-44-88M60-186c22 2 40-6 58-20M-48-214c-18 0-36-4-50-14'), 1.18, goyang * 1.8);
  k.di(1440, 560, () => { k.garis('#050F14', 16, 'M0 0c-8-70 4-120-6-200'); k.garis('#050F14', 9, 'M-4-110c-36-24-52-50-84-66M-6-150c30-24 40-52 72-74M-6-196c-6-34-26-50-40-76'); }, 1.25, -goyang);
  for (let i = 0; i < 15; i++) { const x = 40 + i * 110; if (x > 560 && x < 1080) continue; k.isi('#050F14', `M${x} 560v-74l12-14 12 14v74z`); k.kotak('#050F14', x - 50, 506, 120, 9); }
  // Orang dengan lentera berjalan mendekat
  const jalan = mod(t, PER) / PER, x = 1190 - jalan * 210, y = 566 - jalan * 34, s = 1.2 - jalan * 0.26, langkah = Math.sin(t * 6) * 13;
  // Ia muncul dan menghilang di gelap, supaya adegannya bisa berulang tanpa meloncat.
  c.globalAlpha = Math.min(1, mod(t, PER) * 1.4, (PER - mod(t, PER)) * 1.4);
  k.di(x, y, () => {
    k.isi('rgb(255 198 92 / .2)', () => c.arc(-66, -92, 92, 0, 7)); k.isi('rgb(255 198 92 / .28)', () => c.arc(-66, -92, 54, 0, 7));
    k.garis('#2A0F16', 15, `M-6-50 ${-8 + langkah} 0M8-50 ${10 - langkah} 0`); k.isi('#D8432E', 'M-34-40c0-66 10-112 34-112s34 46 34 112c-20 8-48 8-68 0z'); k.isi('#A82C22', 'M-24-140c0-26 10-40 26-40s26 14 26 40c-14 10-38 10-52 0z'); k.isi('#F0C49A', 'M-22-150c0-14 6-20 14-20l2 28c-10 2-16-2-16-8z');
    k.garis('#D8432E', 14, 'M-14-118-64-124'); k.garis('#2A0F16', 4, 'M-66-122v14'); k.isi('#FFC65C', 'M-78-108h24l5 34h-34z'); k.kotak('#2A0F16', -82, -76, 32, 7); k.kotak('#2A0F16', -78, -112, 24, 6);
  }, s); c.globalAlpha = 1;
  c.strokeStyle = kilat ? '#F5F7FC' : '#5F93A3'; c.lineWidth = 3; c.lineCap = 'butt'; c.beginPath();
  for (let i = 0; i < 90; i++) { const y0 = mod(noise(i) * 700 + t * (760 + noise(i + 50) * 260), 700) - 60, x0 = mod(noise(i + 200) * 1700 - t * 120, 1700) - 50; c.moveTo(x0, y0); c.lineTo(x0 - 8, y0 + 40); } c.stroke();
}

// --- Dua orang bertemu di peron, keretanya datang
function orang(k, t, { rok, baju, rambut, kulit, bawa, jalan }) {
  const l = jalan ? Math.sin(t * 6) * 16 : 0, naik = jalan ? Math.abs(Math.cos(t * 6)) * 3 : Math.sin(t * 2) * 1.5;
  k.garis('#23304F', 19, `M-8-104 ${-10 - l} -4M10-104 ${12 + l} -4`); k.garis('#23304F', 13, `M${-10 - l} 0h14M${12 + l} 0h14`);
  k.di(0, -naik, () => {
    if (rok) k.isi(rok, 'M-30-150h62l22 86c-30 10-76 10-106 0z');
    k.isi(baju, 'M-32-128c-6-60 2-100 34-100s38 40 32 100c-20 6-46 6-66 0z'); k.kotak(kulit, -8, -244, 20, 26); k.bulat(kulit, 4, -262, 27); k.isi(rambut, 'M-28-262c-4-30 12-44 32-44 18 0 30 10 28 28-14 0-24-4-30-10-2 14-6 20-12 24l-2 26c-10-2-16-12-16-24z');
    if (bawa) { k.garis(baju, 15, 'M-14-206c-14 26-16 50-14 78'); k.isi('#FFB84D', 'M-66-128h62v52h-62z'); k.garis('#23304F', 5, 'M-46-128v-14h22v14'); } else { k.isi(rambut, 'M-28-262c-8 30-8 50 0 70 10 0 16-4 18-10z'); k.garis(baju, 15, `M8-204 ${44} ${-176 - Math.sin(t * 3) * 6}l${22}-${20}`); }
  });
}
function peron(c, t) {
  const k = kuas(c), u = mod(t, PER);
  k.kotak('#FFD9B8', 0, 0, W, H); k.bulat('#FFF3DC', 1080, 250, 120);
  k.isi('#F2A9A0', 'M0 330 160 236l120 60 180-120 210 130 160-70 220 104 190-150 170 110 190-80v260H0z'); k.isi('#D97F8C', 'M0 380c200-60 380 10 600-20s380-50 600 0 280 10 400-20v140H0z');
  for (let i = 0; i < 4; i++) { const x = mod(i * 480 + t * 9, 1900) - 200, y = 90 + noise(i + 30) * 80; k.isi('#FFF3DC', `M${x} ${y}h150a14 14 0 0 0 0-28h-30a28 28 0 0 0-52-8 20 20 0 0 0-34 8h-34a14 14 0 0 0 0 28z`); }
  // Kereta masuk, berhenti, lalu berangkat lagi
  const datang = u < 6 ? -2300 + 2300 * (1 - (1 - u / 6) ** 3) : u > 11 ? 420 * (u - 11) ** 2 : 0;
  c.save(); c.translate(datang, 0);
  for (let g = 0; g < 3; g++) {
    const x = -520 + g * 730; k.isi('#2C6E8F', `M${x} 432V222c0-14 10-24 24-24h664${g === 2 ? 'c60 0 104 90 110 200v34' : 'c14 0 24 10 24 24v210'}z`); k.kotak('#F5F7FC', x, 352, g === 2 ? 794 : 712, 22); k.kotak('#FFB84D', x, 374, g === 2 ? 797 : 712, 8);
    for (let j = 0; j < 5; j++) { const p = j === 2, wx = x + 34 + j * 134; k.kotak('#173E54', wx, 236, p ? 82 : 98, p ? 196 : 86); k.kotak(p ? '#FFE6B0' : '#FFE6B0', wx + 7, 243, p ? 68 : 84, p ? 182 : 72); if (!p && noise(g * 5 + j) > 0.35) { k.bulat('#B45A66', wx + 46, 290, 15); k.isi('#B45A66', `M${wx + 20} 315c0-16 12-22 26-22s26 6 26 22z`); } if (p) k.kotak('#173E54', wx + 38, 236, 6, 196); }
    if (g === 2) k.isi('#FFE6B0', `M${x + 716} 236h22c20 24 34 56 40 88h-62z`);
  }
  c.restore();
  k.kotak('#8E4A63', 0, 432, W, 26); k.kotak('#F5E3D0', 0, 458, W, 142); k.kotak('#FFB84D', 0, 470, W, 12); for (let i = 0; i < 9; i++) k.isi('#E9CDB8', `M${i * 200} 600l40-118h8l-32 118z`);
  // Atap dan tiang peron
  k.kotak('#8E2F4C', 0, 0, W, 52); for (let i = 0; i < 27; i++) k.isi(i % 2 ? '#F5F7FC' : '#8E2F4C', `M${i * 60} 52h60v22c0 34-60 34-60 0z`);
  for (const x of [150, 1450]) { k.kotak('#5C1D36', x, 60, 26, 420); k.isi('#5C1D36', `M${x - 74} 74h174l-74 78h-26z`); k.kotak('#5C1D36', x - 14, 466, 54, 20); }
  k.garis('#5C1D36', 6, 'M800 74v34'); k.kotak('#23304F', 706, 108, 188, 62); k.kotak('#FFE6B0', 716, 118, 168, 42); k.bulat('#23304F', 742, 139, 14); k.kotak('#23304F', 770, 128, 96, 8); k.kotak('#23304F', 770, 144, 62, 8);
  k.isi('#5C1D36', 'M250 560v-60h210v60h-16v-34H266v34z'); k.kotak('#8E2F4C', 242, 488, 226, 16); k.kotak('#8E2F4C', 242, 440, 226, 30);
  const temu = halus((u - 3.5) / 6), jalan = temu > 0.001 && temu < 0.999;
  k.di(610 + temu * 128, 566, () => orang(k, t, { baju: '#2F7F6B', rambut: '#2A1420', kulit: '#C98A5E', bawa: true, jalan }), 0.98);
  k.di(1040 - temu * 166, 566, () => { c.scale(-1, 1); orang(k, t + 0.3, { rok: '#D8432E', baju: '#FFF3DC', rambut: '#5C1D36', kulit: '#EDB98C', jalan }); }, 0.94);
  if (temu >= 0.999) { const n = Math.min(1, (u - 9.5) * 2), s = n * (1 + Math.sin(t * 4) * 0.05); k.di(806, 250, () => k.isi('#FF5C2E', 'M0 26C-34 2-34-26-16-28-6-29 0-20 0-14 0-20 6-29 16-28 34-26 34 2 0 26z'), s * 1.1); }
}

const URUTAN = [kejar, rumah, peron];
/** Menggambar film pada detik ke-t. `c` sudah diskalakan ke ukuran W x H. `adegan`: hanya satu adegan, berulang tanpa putus. */
export function draw(c, t, adegan) {
  const u = adegan === undefined ? mod(t, LONG) : t; c.save(); c.beginPath(); c.rect(0, 0, W, H); c.clip(); URUTAN[adegan ?? Math.floor(u / PER)](c, u); c.restore();
}
export const jam = (t) => { const s = Math.max(0, Math.floor(t)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
