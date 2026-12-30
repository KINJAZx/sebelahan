// Gambar kamera contoh untuk beranda: orang bergaya datar yang berkedip dan mengangguk. Bukan kamera sungguhan.
const T = '#1E0610';
const ORANG = {
  0: { latar: '#A9D0FF', kulit: '#C98A5E', baju: '#FF5C2E', rambut: (f) => { f(T, 'M160 34a34 34 0 1 0 .1 0z'); f(T, 'M92 128c0-54 28-76 68-76s68 22 68 76l-14 6c-4-28-20-40-54-44-30 2-50 16-54 44z'); } },
  2: { latar: '#FFB1C8', kulit: '#E2A878', baju: '#2F62A8', rambut: (f) => f('#F5F7FC', 'M160 40c-52 0-82 34-82 88 0 44-10 78-34 112h232c-24-34-34-68-34-112 0-54-30-88-82-88zm0 36c34 0 50 22 50 56 0 36-22 60-50 60s-50-24-50-60c0-34 16-56 50-56z') },
};
export function wajah(i) {
  const o = ORANG[i], canvas = Object.assign(document.createElement('canvas'), { width: 320, height: 240 }), c = canvas.getContext('2d');
  const f = (warna, d) => { c.fillStyle = warna; c.fill(new Path2D(d), 'evenodd'); };
  const stream = canvas.captureStream(15), track = stream.getVideoTracks()[0];
  const gambar = () => {
    if (track.readyState !== 'live') return; setTimeout(gambar, 66);
    const t = performance.now() / 1000 + i, kedip = t % 3.4 < 0.14;
    c.fillStyle = o.latar; c.fillRect(0, 0, 320, 240); c.fillStyle = 'rgb(255 255 255 / .35)'; c.fillRect(22, 24, 62, 78);
    f(o.baju, 'M50 250c4-46 48-62 110-62s106 16 110 62z'); c.save(); c.translate(160, 150); c.rotate(Math.sin(t * 1.3) * 0.045); c.translate(-160, -150 + Math.sin(t * 2.1) * 2);
    if (i !== 2) f(o.kulit, 'M140 170h40v28c0 24-40 24-40 0z');
    f(o.kulit, 'M160 74c36 0 54 24 54 60s-24 62-54 62-54-26-54-62 18-60 54-60z'); o.rambut(f);
    c.fillStyle = c.strokeStyle = T; c.lineWidth = 5; c.lineCap = 'round';
    for (const x of [140, 180]) { c.beginPath(); if (kedip) { c.moveTo(x - 6, 134); c.lineTo(x + 6, 134); c.stroke(); } else { c.arc(x, 133, 5.5, 0, 7); c.fill(); } }
    c.beginPath(); c.arc(160, 150, 15, 0.25, 2.9); c.stroke(); c.restore();
  };
  gambar(); return stream;
}
