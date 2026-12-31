// Adapter Netflix: sisipkan [Logo Sebelahan] Create Party tepat di samping tombol (+) pada kartu hover/modal,
// auto-play film saat diklik, dan sinkronisasi aman memakai jembatan Cadmium MAIN world.
import { ext } from '../lib/api.js';
import { resolveVideo } from '../../shared/services.js';
import { cleanDocTitle, createHtml5Adapter, findAddButton, findMainVideo, findPlayButton } from './html5.js';

let bridgeInjected = false;
let cadmium = { hasApi: false };
const nfListeners = new Set();

function ensureBridge() {
  if (bridgeInjected) return;
  bridgeInjected = true;
  window.addEventListener('message', (e) => {
    if (e.source !== window || !e.data || e.data.sblNf !== 'state') return;
    cadmium = e.data.data || { hasApi: false };
    if (e.data.changed) for (const fn of nfListeners) fn();
  });
  try {
    const s = document.createElement('script');
    s.src = ext.runtime.getURL('bridge/netflix-main.js');
    s.onload = () => s.remove();
    (document.head || document.documentElement).append(s);
  } catch { /* fallback HTML5 tetap jalan */ }
}

const sendNf = (op, value) => window.postMessage({ sblNf: 'cmd', op, value }, '*');

function extractWatchUrl(scope) {
  const roots = [scope, scope.closest?.('.previewModal--wrapper, .detail-modal, .previewModal--container, .title-card-container, .billboard-row, [role="dialog"]')].filter(Boolean);
  for (const r of roots) {
    const watchLink = r.querySelector?.('a[href*="/watch/"]');
    if (watchLink) {
      const hit = resolveVideo(new URL(watchLink.getAttribute('href'), location.origin).href);
      if (hit) return hit.url;
    }
    const titleLink = r.querySelector?.('a[href*="/title/"]');
    if (titleLink) {
      const m = titleLink.getAttribute('href').match(/\/title\/(\d+)/);
      if (m) return `https://www.netflix.com/watch/${m[1]}`;
    }
  }
  const jbv = new URLSearchParams(location.search).get('jbv');
  if (jbv && /^\d+$/.test(jbv)) return `https://www.netflix.com/watch/${jbv}`;
  const pathTitle = location.pathname.match(/\/title\/(\d+)/);
  if (pathTitle) return `https://www.netflix.com/watch/${pathTitle[1]}`;
  const cur = resolveVideo(location.href);
  return cur ? cur.url : null;
}

function extractTitle(scope) {
  const modal = scope.closest?.('.previewModal--wrapper, .detail-modal, .previewModal--container, .title-card-container, .billboard-row, [role="dialog"]') || scope;
  const cand = modal.querySelector?.('[data-uia="title-logo"], .previewModal--boxart, .title-logo, h1, h2, h3, img[alt]');
  const t = cand?.getAttribute?.('alt') || cand?.textContent || '';
  return t.trim().slice(0, 120) || cleanDocTitle(/\s*[-–|]\s*Netflix$/i);
}

const CONTROL_SELECTORS = [
  '.buttonControls--container',
  '[data-uia="mini-modal-controls"]',
  '[data-uia="detail-modal-controls"]',
  '.previewModal--controls',
  '.billboard-links',
];

export const netflixAdapter = {
  id: 'netflix',
  init() { ensureBridge(); },

  scanAnchors() {
    const out = [];
    const seen = new Set();
    for (const sel of CONTROL_SELECTORS) {
      for (const box of document.querySelectorAll(sel)) {
        if (seen.has(box)) continue;
        seen.add(box);
        const addBtn = findAddButton(box, [
          '[data-uia="add-to-my-list"]',
          '[data-uia="add-to-my-list-button"]',
          '[data-uia="my-list-button"]',
          'button[aria-label*="Daftar Saya" i]',
          'button[aria-label*="My List" i]',
        ]);
        const playBtn = findPlayButton(box, ['[data-uia="play-button"]', 'a[href*="/watch/"]', 'button[aria-label*="Putar" i]', 'button[aria-label*="Play" i]']);
        const insertAfter = addBtn || playBtn;
        if (!insertAfter) continue;
        // Naik ke anak langsung dari baris kontrol (box) supaya tombol tidak menumpuk vertikal di dalam wrapper tombol (+).
        let slot = insertAfter;
        while (slot && slot.parentElement && slot.parentElement !== box) slot = slot.parentElement;
        const container = slot && slot.parentElement === box ? box : (insertAfter.parentElement || box);
        const anchorNode = container === box ? slot : insertAfter;
        const compact = !!box.closest('.mini-modal, .previewModal--player_container, .previewModal--info') && !box.closest('.detail-modal');
        const videoUrl = extractWatchUrl(box);
        const title = extractTitle(box);
        out.push({
          container,
          insertAfter: anchorNode,
          videoUrl,
          title,
          compact,
          triggerPlay: () => {
            if (playBtn) playBtn.click();
            else if (videoUrl) location.assign(videoUrl);
          },
        });
      }
    }
    return out;
  },

  currentVideo() {
    const hit = resolveVideo(location.href);
    if (!hit) return null;
    const h = document.querySelector('[data-uia="video-title"], .watch-video h4, .ellipsize-text');
    return { ...hit, title: (h?.textContent || cleanDocTitle(/\s*[-–|]\s*Netflix$/i)).trim().slice(0, 120) };
  },

  createPlayerAdapter() {
    ensureBridge();
    const html5 = createHtml5Adapter({
      getVideo: () => document.querySelector('.watch-video video') || findMainVideo(),
      canRate: false,
      settle: 800,
      verify: true,
      lagging: true,
    });
    let everPlayed = false;
    return {
      get canRate() { return !cadmium.hasApi; },
      settle: 900,
      verify: false,
      lagging: true,
      driftHard: 2.5,
      read() {
        if (cadmium.hasApi && cadmium.ready) {
          if (cadmium.playing || cadmium.position > 0) everPlayed = true;
          return {
            ready: true,
            playing: cadmium.playing,
            position: cadmium.position,
            duration: cadmium.duration,
            stalled: !!cadmium.loading,
            ad: false,
            live: false,
            ended: !!cadmium.ended,
            source: location.pathname,
            passive: !everPlayed,
            unsure: !!cadmium.loading,
          };
        }
        return html5.read();
      },
      play() {
        if (cadmium.hasApi) { sendNf('play'); return Promise.resolve(); }
        return html5.play();
      },
      pause() {
        if (cadmium.hasApi) sendNf('pause');
        else html5.pause();
      },
      seek(sec) {
        if (cadmium.hasApi) sendNf('seek', sec);
        else html5.seek(sec);
      },
      rate(r) {
        if (!cadmium.hasApi) html5.rate(r);
      },
      listen(fn) {
        // Saat Cadmium aktif, abaikan event mentah <video> MSE/DRM agar buffering internal tidak memicu jeda/geser palsu.
        const stopHtml = html5.listen(() => { if (!cadmium.hasApi) fn(); });
        nfListeners.add(fn);
        return () => { stopHtml(); nfListeners.delete(fn); };
      },
    };
  },
};
