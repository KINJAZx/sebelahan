// Pemutar YouTube resmi (IFrame API) sebagai adaptor untuk Controller.
let api;
const load = () => (api ||= new Promise((ok, no) => {
  // Skripnya memuat skrip kedua yang bisa macet tanpa galat, jadi beri batas waktu.
  const gagal = () => { clearTimeout(batas); s.remove(); api = null; delete window.YT; delete window.YTConfig; no(new Error('YouTube tidak termuat')); }, batas = setTimeout(gagal, 7000), s = document.createElement('script');
  window.onYouTubeIframeAPIReady = () => { clearTimeout(batas); ok(window.YT); };
  s.src = 'https://www.youtube.com/iframe_api'; s.onerror = gagal; document.head.append(s);
}));
/** Memuat pemutar lebih awal, dan sekali lagi bila yang pertama gagal. */
export const siapkanYouTube = () => load().catch(() => load());

// Belum pernah diputar (-1) atau baru dimuat (5): diamnya bukan karena dijeda orang.
const BELUM = (s) => s === -1 || s === 5;

export async function createYouTube(slot, videoId, { onError }) {
  const YT = await siapkanYouTube();
  const target = document.createElement('div'), box = document.createElement('div'); box.append(target); slot.replaceChildren(box);
  const subs = new Set(); let waiting = null;
  const player = await new Promise((ok) => {
    const p = new YT.Player(target, {
      width: '100%', height: '100%', videoId,
      playerVars: { autoplay: 0, controls: 1, fs: 0, rel: 0, playsinline: 1, origin: location.origin },
      events: {
        onReady: () => ok(p), onError: (e) => { onError(e.data); ok(p); },
        onStateChange: ({ data }) => { if (data === 1) { waiting?.ok(); waiting = null; } for (const f of subs) f(); },
        onAutoplayBlocked: () => { waiting?.no(Object.assign(new Error('ditahan'), { name: 'NotAllowedError' })); waiting = null; },
      },
    });
  });
  const state = () => player.getPlayerState?.() ?? -1;
  return {
    player, canRate: false, settle: 1500, lagging: true,
    read() {
      const s = state(), duration = player.getDuration?.() || 0, live = !!player.getVideoData?.()?.isLive;
      return { ready: s !== undefined && (duration > 0 || s >= 0), source: player.getVideoData?.()?.video_id, ad: false, live, playing: s === 1 || s === 3, passive: BELUM(s), ended: s === 0, position: player.getCurrentTime?.() || 0, duration, stalled: s === 3 };
    },
    play: () => new Promise((ok, no) => {
      waiting?.ok(); const mine = waiting = { ok, no }; player.playVideo();
      // Tidak semua browser memberi tahu bahwa pemutaran otomatis ditahan. Kalau tetap belum mulai, minta pengguna mengeklik.
      setTimeout(() => { if (waiting === mine && BELUM(state())) { waiting = null; no(Object.assign(new Error('belum mulai'), { name: 'NotAllowedError' })); } }, 2500);
    }),
    pause: () => player.pauseVideo(), seek: (s) => player.seekTo(s, true), rate() {},
    listen(fn) {
      subs.add(fn);
      // Menggeser saat dijeda tidak selalu mengirim perubahan status, jadi posisi ikut diawasi.
      let pos = player.getCurrentTime?.() || 0, at = Date.now();
      const t = setInterval(() => { const now = player.getCurrentTime?.() || 0, dt = (Date.now() - at) / 1000, moved = now - pos; if (Math.abs(moved) > 1 && Math.abs(moved - (state() === 1 ? dt : 0)) > 1) fn(); pos = now; at = Date.now(); }, 400);
      return () => { subs.delete(fn); clearInterval(t); };
    },
    destroy() { waiting?.ok(); player.destroy?.(); box.remove(); },
  };
}
