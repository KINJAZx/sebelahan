// Jembatan MAIN world khusus Netflix agar seek/play/pause memakai Cadmium API resmi tanpa error MSE M7375.
(() => {
  if (window.__sebelahanNfBridge) return;
  window.__sebelahanNfBridge = true;

  function getCadmium() {
    try {
      const api = window.netflix?.appContext?.state?.playerApp?.getAPI?.();
      const vp = api?.videoPlayer;
      if (!vp) return null;
      const ids = vp.getAllPlayerSessionIds?.() || [];
      const id = ids.find((x) => String(x).includes('watch')) || ids[0];
      return id ? vp.getVideoPlayerBySessionId(id) : null;
    } catch { return null; }
  }

  function snapshot() {
    const p = getCadmium();
    if (!p) return { hasApi: false };
    try {
      const pos = Number(p.getCurrentTime?.()) / 1000;
      const dur = Number(p.getDuration?.()) / 1000;
      const paused = !!p.isPaused?.();
      const ready = Number.isFinite(pos) && Number.isFinite(dur) && dur > 0;
      const loading = !!(p.isLoading?.() || p.getBusy?.());
      return {
        hasApi: true,
        ready,
        playing: ready && !paused,
        paused,
        position: Number.isFinite(pos) ? pos : 0,
        duration: Number.isFinite(dur) ? dur : 0,
        loading,
        ended: ready && dur > 0 && pos >= dur - 0.5 && paused,
      };
    } catch { return { hasApi: false }; }
  }

  let prev = null;
  function emit(forceChanged = false) {
    const s = snapshot();
    if (!s.hasApi) return;
    const now = performance.now();
    let changed = forceChanged;
    if (!changed && prev && s.ready && prev.ready) {
      const dt = (now - prev.at) / 1000;
      const expected = prev.playing ? prev.position + dt : prev.position;
      if (s.playing !== prev.playing || s.ended !== prev.ended || Math.abs(s.position - expected) > 0.75) {
        changed = true;
      }
    }
    prev = { ...s, at: now };
    window.postMessage({ sblNf: 'state', data: s, changed }, '*');
  }

  window.addEventListener('message', (e) => {
    if (e.source !== window || !e.data || e.data.sblNf !== 'cmd') return;
    const { op, value } = e.data;
    const p = getCadmium();
    if (!p) return;
    try {
      if (op === 'play') p.play?.();
      else if (op === 'pause') p.pause?.();
      else if (op === 'seek' && Number.isFinite(value)) p.seek?.(Math.max(0, Math.round(value * 1000)));
    } catch { /* abaikan galat internal */ }
    // Pembaruan dari perintah kita sendiri: segarkan snapshot tanpa memicu changed sebagai aksi pengguna.
    prev = { ...snapshot(), at: performance.now() };
    window.postMessage({ sblNf: 'state', data: prev, changed: false }, '*');
  });

  setInterval(() => {
    if (!location.pathname.includes('/watch/')) return;
    emit(false);
  }, 200);
})();
