// Adapter HTML5 <video> dasar + pencari tombol (+) & judul yang tahan perubahan class CSS provider.

export function findVideos(root = document, out = []) {
  for (const v of root.querySelectorAll('video')) out.push(v);
  for (const el of root.querySelectorAll('*')) {
    if (el.shadowRoot) findVideos(el.shadowRoot, out);
  }
  return out;
}

/** Memilih pemutar video utama terbesar yang terlihat (mengabaikan pratinjau kartu kecil saat halaman tonton aktif). */
export function findMainVideo(root = document) {
  const vids = findVideos(root);
  let best = null, bestScore = -1;
  for (const v of vids) {
    const r = v.getBoundingClientRect();
    const area = r.width * r.height;
    if (area < 40_000 && vids.length > 1) continue;
    const score = area + (v.readyState >= 1 ? 1e7 : 0) + (!v.paused ? 5e6 : 0) + (Number.isFinite(v.duration) && v.duration > 30 ? 2e6 : 0);
    if (score > bestScore) { best = v; bestScore = score; }
  }
  return best || vids[0] || null;
}

export function createHtml5Adapter({ getVideo = findMainVideo, isAd = () => false, canRate = true, settle = 500, verify = false, lagging = false } = {}) {
  let everPlayed = false;
  let current = null;
  let unbind = null;
  let watchTimer = 0;

  const read = () => {
    const v = getVideo();
    if (!v || v.readyState < 1) return null;
    if (!v.paused && v.currentTime > 0) everPlayed = true;
    const dur = Number.isFinite(v.duration) ? v.duration : 0;
    const live = v.duration === Infinity;
    return {
      ready: true,
      playing: !v.paused && !v.ended,
      position: v.currentTime || 0,
      duration: dur,
      stalled: v.readyState < 3 && !v.paused && !v.ended,
      ad: !!isAd(),
      live,
      ended: !!v.ended,
      source: v.currentSrc || v.src || 'video',
      passive: !everPlayed,
      unsure: !!v.seeking,
    };
  };

  return {
    canRate,
    settle,
    verify,
    lagging,
    read,
    play() {
      const v = getVideo();
      return v ? v.play() : Promise.resolve();
    },
    pause() {
      const v = getVideo();
      if (v) v.pause();
    },
    seek(sec) {
      const v = getVideo();
      if (v && Number.isFinite(sec)) v.currentTime = Math.max(0, sec);
    },
    rate(r) {
      const v = getVideo();
      if (v && canRate && v.playbackRate !== r) v.playbackRate = r;
    },
    listen(fn) {
      const events = ['play', 'pause', 'seeked', 'seeking', 'ended', 'loadedmetadata', 'ratechange'];
      const bind = () => {
        const v = getVideo();
        if (v === current) return;
        unbind?.();
        current = v;
        if (!v) { unbind = null; return; }
        const h = () => { if (!v.paused) everPlayed = true; fn(); };
        for (const ev of events) v.addEventListener(ev, h);
        unbind = () => { for (const ev of events) v.removeEventListener(ev, h); };
      };
      bind();
      watchTimer = setInterval(bind, 600);
      return () => { clearInterval(watchTimer); unbind?.(); current = null; unbind = null; };
    },
  };
}

const ADD_RE = /(my list|daftar saya|watchlist|add to|tambahkan|tambah ke|simpan|bookmark|\+)/i;
const PLAY_RE = /(play|putar|tonton|lanjutkan|resume|watch now|mulai)/i;

/** Mencari tombol (+) / My List / Watchlist di dalam grup aksi kartu atau halaman detail. */
export function findAddButton(container, extraSelectors = []) {
  for (const sel of extraSelectors) {
    const hit = container.querySelector(sel);
    if (hit && !hit.classList.contains('sbl-create-btn')) return hit;
  }
  const btns = [...container.querySelectorAll('button, a[role="button"]')].filter((b) => !b.classList.contains('sbl-create-btn'));
  for (const b of btns) {
    const label = `${b.getAttribute('aria-label') || ''} ${b.getAttribute('title') || ''} ${b.dataset.uia || ''} ${b.dataset.testid || ''} ${b.textContent || ''}`;
    if (ADD_RE.test(label)) return b;
  }
  return null;
}

export function findPlayButton(container, extraSelectors = []) {
  for (const sel of extraSelectors) {
    const hit = container.querySelector(sel);
    if (hit && !hit.classList.contains('sbl-create-btn')) return hit;
  }
  const btns = [...container.querySelectorAll('a[href], button')].filter((b) => !b.classList.contains('sbl-create-btn'));
  for (const b of btns) {
    const label = `${b.getAttribute('aria-label') || ''} ${b.getAttribute('title') || ''} ${b.dataset.uia || ''} ${b.dataset.testid || ''} ${b.textContent || ''}`;
    if (PLAY_RE.test(label)) return b;
  }
  return btns[0] || null;
}

export function cleanDocTitle(suffixRe) {
  return (document.title || '').replace(suffixRe, '').trim().slice(0, 120);
}
