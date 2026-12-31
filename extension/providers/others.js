// Adapter untuk 6 layanan streaming lainnya: Disney+, Disney+ Hotstar, HBO Max, Prime Video, Vidio, dan Viu.
// Semuanya memakai pencari tombol (+) / Watchlist / My List yang tahan perubahan class + pemutar HTML5 (termasuk Shadow DOM).
import { resolveVideo } from '../../shared/services.js';
import { cleanDocTitle, createHtml5Adapter, findAddButton, findMainVideo, findPlayButton } from './html5.js';

function makeGenericAdapter(cfg) {
  return {
    id: cfg.id,
    init() {},

    scanAnchors() {
      const out = [];
      const seen = new Set();
      for (const sel of cfg.actionContainers) {
        for (const box of document.querySelectorAll(sel)) {
          if (seen.has(box)) continue;
          seen.add(box);
          const addBtn = findAddButton(box, cfg.addSelectors || []);
          const playBtn = findPlayButton(box, cfg.playSelectors || []);
          const insertAfter = addBtn || playBtn;
          if (!insertAfter) continue;
          const scope = box.closest(cfg.cardScope || 'article, section, [role="dialog"], main') || document;
          let videoUrl = null;
          for (const a of scope.querySelectorAll('a[href]')) {
            const hit = resolveVideo(new URL(a.getAttribute('href'), location.origin).href);
            if (hit && hit.service === cfg.id) { videoUrl = hit.url; break; }
          }
          if (!videoUrl) {
            const cur = resolveVideo(location.href);
            if (cur && cur.service === cfg.id) videoUrl = cur.url;
          }
          const h = scope.querySelector(cfg.titleSelectors || 'h1, h2, h3, img[alt]');
          const title = (h?.textContent || h?.getAttribute?.('alt') || cleanDocTitle(cfg.titleSuffix)).trim().slice(0, 120);
          out.push({
            container: insertAfter.parentElement || box,
            insertAfter,
            videoUrl,
            title,
            compact: !!cfg.compactCheck?.(box),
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
      if (!hit || hit.service !== cfg.id) return null;
      const h = document.querySelector(cfg.titleSelectors || 'h1, h2');
      return { ...hit, title: (h?.textContent || cleanDocTitle(cfg.titleSuffix)).trim().slice(0, 120) };
    },

    createPlayerAdapter() {
      return createHtml5Adapter({
        getVideo: cfg.getVideo || findMainVideo,
        isAd: cfg.isAd || (() => false),
        canRate: true,
        settle: cfg.settle || 600,
      });
    },
  };
}

export const disneyAdapter = makeGenericAdapter({
  id: 'disney',
  actionContainers: ['[data-testid="details-action-buttons"]', '[data-testid="hero-actions"]', '[class*="controls" i]', '[class*="actions" i]'],
  addSelectors: ['[data-testid="watchlist-button"]', 'button[aria-label*="Watchlist" i]', 'button[aria-label*="Daftar" i]'],
  playSelectors: ['[data-testid="play-button"]', 'a[href*="/play/"]', 'a[href*="/video/"]'],
  titleSuffix: /\s*\|\s*Disney\+.*$/i,
});

export const hotstarAdapter = makeGenericAdapter({
  id: 'hotstar',
  actionContainers: ['[data-testid*="action" i]', '[class*="action" i]', '[class*="cta" i]'],
  addSelectors: ['[data-testid*="watchlist" i]', 'button[aria-label*="Watchlist" i]', 'button[aria-label*="Daftar" i]'],
  playSelectors: ['[data-testid*="watch" i]', 'a[href*="/watch"]'],
  isAd: () => !!document.querySelector('[class*="ad-container" i], [data-testid*="ad-label" i]'),
  titleSuffix: /\s*-\s*Disney\+\s*Hotstar.*$/i,
});

export const hbomaxAdapter = makeGenericAdapter({
  id: 'hbomax',
  actionContainers: ['[data-testid*="action" i]', '[class*="ButtonRow" i]', '[class*="action" i]'],
  addSelectors: ['[data-testid*="mylist" i]', '[data-testid*="watchlist" i]', 'button[aria-label*="My List" i]'],
  playSelectors: ['[data-testid*="play" i]', 'a[href*="/video/watch/"]'],
  titleSuffix: /\s*\|\s*(?:HBO\s*)?Max.*$/i,
});

export const primeAdapter = makeGenericAdapter({
  id: 'prime',
  actionContainers: ['[data-automation-id="action-buttons"]', '.dv-dp-node-playback', '[data-testid*="action" i]', '[class*="hover" i]'],
  addSelectors: ['[data-testid="watchlist-button"]', '.dv-dp-node-watchlist button', 'button[aria-label*="Watchlist" i]'],
  playSelectors: ['[data-automation-id="play-button"]', 'a[href*="/detail/"]'],
  titleSelectors: '[data-automation-id="title"], h1, h2',
  settle: 700,
  titleSuffix: /\s*[-–|]\s*Prime Video.*$/i,
});

export const vidioAdapter = makeGenericAdapter({
  id: 'vidio',
  actionContainers: ['.watch-action', '[class*="action" i]', '[class*="cta" i]', '.video-info__actions'],
  addSelectors: ['[class*="my-list" i]', 'button[aria-label*="Daftar" i]', 'button[aria-label*="My List" i]'],
  playSelectors: ['a[href*="/watch/"]', 'a[href*="/live/"]'],
  isAd: () => !!document.querySelector('.ima-ad-container[style*="block"], [class*="ad-playing" i]'),
  titleSuffix: /\s*-\s*Vidio.*$/i,
});

export const viuAdapter = makeGenericAdapter({
  id: 'viu',
  actionContainers: ['[class*="action" i]', '[class*="btn-group" i]', '[class*="detail" i]'],
  addSelectors: ['[class*="bookmark" i]', 'button[aria-label*="Bookmark" i]', 'button[aria-label*="Simpan" i]'],
  playSelectors: ['a[href*="/vod/"]'],
  isAd: () => !!document.querySelector('[class*="ad-container" i] video'),
  titleSuffix: /\s*[-–|]\s*Viu.*$/i,
});
