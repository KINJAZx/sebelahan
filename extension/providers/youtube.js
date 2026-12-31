// Adapter YouTube: tombol Create Party di halaman tonton (di samping tombol aksi) & kartu beranda, plus sinkronisasi HTML5 + deteksi iklan.
import { resolveVideo } from '../../shared/services.js';
import { cleanDocTitle, createHtml5Adapter, findMainVideo } from './html5.js';

export const youtubeAdapter = {
  id: 'youtube',
  init() {},

  scanAnchors() {
    const out = [];
    // 1. Halaman tonton YouTube: di bar aksi tepat sebelah Like / Bagikan / Simpan
    const watchActions = document.querySelector('#above-the-fold #top-level-buttons-computed, ytd-watch-metadata #actions #top-level-buttons-computed, #actions-inner #top-level-buttons-computed');
    const cur = this.currentVideo();
    if (watchActions && cur) {
      out.push({
        container: watchActions,
        insertAfter: watchActions.lastElementChild || undefined,
        videoUrl: cur.url,
        title: cur.title,
        compact: false,
        triggerPlay: () => {
          const v = document.querySelector('video.html5-main-video');
          v?.play?.().catch(() => {});
        },
      });
    }
    // 2. Kartu video di beranda / pencarian YouTube
    for (const card of document.querySelectorAll('ytd-rich-item-renderer, ytd-video-renderer, ytd-grid-video-renderer')) {
      const link = card.querySelector('a#video-title-link, a#video-title, a[href*="/watch?v="]');
      const meta = card.querySelector('#details, #meta');
      if (!link || !meta) continue;
      const hit = resolveVideo(new URL(link.getAttribute('href'), location.origin).href);
      if (!hit) continue;
      out.push({
        container: meta,
        insertAfter: meta.lastElementChild || undefined,
        videoUrl: hit.url,
        title: (link.textContent || link.getAttribute('title') || '').trim().slice(0, 120),
        compact: true,
        triggerPlay: () => { link.click(); },
      });
    }
    return out;
  },

  currentVideo() {
    const hit = resolveVideo(location.href);
    if (!hit) return null;
    const h = document.querySelector('ytd-watch-metadata h1 yt-formatted-string, #title h1');
    return { ...hit, title: (h?.textContent || cleanDocTitle(/\s*-\s*YouTube$/i)).trim().slice(0, 120) };
  },

  createPlayerAdapter() {
    return createHtml5Adapter({
      getVideo: () => document.querySelector('video.html5-main-video') || findMainVideo(),
      isAd: () => !!document.querySelector('.ad-showing, .ad-interrupting'),
      canRate: true,
      settle: 400,
    });
  },
};
