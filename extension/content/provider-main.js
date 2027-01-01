// Content script utama di 8 situs provider streaming:
// 1. Menyisipkan tombol [Logo Sebelahan] Create Party pada film yang ditonton & kartu yang membuka film.
// 2. Party HANYA dibuat dengan URL film asli (bukan beranda /browse); tamu yang masuk langsung dialihkan otomatis ke film host.
// 3. Memuat sidebar LIVE dari sebelahan.com/ext-sidebar supaya seluruh pembaruan UI, suara, kamera, dan sinkronisasi otomatis terupdate tanpa install ulang ekstensi.
import { DEFAULT_SERVER, ext, sendMsg } from '../lib/api.js';
import { Controller } from '../../shared/controller.js';
import { resolveVideo } from '../../shared/services.js';
import { getProviderAdapter } from '../providers/index.js';

const adapter = getProviderAdapter();
if (adapter) {
  adapter.init();
  const EXT_VERSION = ext.runtime.getManifest().version;
  const ICON_URL = ext.runtime.getURL('icons/icon-48.png');
  const LOCAL_SIDEBAR_URL = ext.runtime.getURL('sidebar/sidebar.html');
  const safeOrigin = (u) => {
    try { const o = new URL(u).origin; return o && o !== 'null' ? o : '*'; } catch { return '*'; }
  };

  let sidebarHost = null, sidebarFrame = null, reopenBtn = null, cornerPill = null;
  let sidebarOpen = false, unread = 0;
  let activeState = null, roomVideo = null, serverOffset = 0, mayControl = true, isHost = false;
  let activeSidebarOrigin = '*', sidebarReady = false, fallbackTimer = 0;
  let controller = null, currentVideoId = null, lastUrl = location.href;
  let scanTimer = 0, creating = false, redirecting = false;
  let lastPlayerGestureAt = 0, lastSidebarAt = 0;

  // Hanya interaksi nyata pengguna langsung pada pemutar (klik/sentuh video atau tombol kontrol putar) yang boleh mengubah status putar party.
  const PLAYER_KEYS = new Set([
    'Space', 'ArrowLeft', 'ArrowRight', 'KeyK', 'KeyJ', 'KeyL', 'Enter',
    'MediaPlayPause', 'MediaTrackNext', 'MediaTrackPrevious', 'Home', 'End',
  ]);
  const isSidebarOrEditable = (node) => {
    if (!node || node.nodeType !== 1) return false;
    if (node.closest?.('#sbl-sidebar-host, #sbl-reopen-btn, .sbl-create-btn')) return true;
    const tag = node.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
    return Boolean(node.isContentEditable || node.closest?.('[contenteditable="true"], [contenteditable=""]'));
  };
  // Tombol non-putar (volume, subtitle, audio, layar penuh, daftar episode) tidak boleh dianggap aksi play/pause/geser.
  const isNonPlaybackControl = (node) => Boolean(node?.closest?.(
    '[data-uia*="volume" i], [data-uia*="subtitle" i], [data-uia*="audio" i], [data-uia*="fullscreen" i], [data-uia*="flag" i], [data-uia*="episodes" i], [data-uia*="back-to-browse" i], [aria-label*="Volume" i], [aria-label*="Subtitle" i], [aria-label*="Audio" i], [aria-label*="Layar penuh" i], [aria-label*="Fullscreen" i]'
  ));
  const noteSidebarUse = () => {
    lastSidebarAt = Date.now();
    lastPlayerGestureAt = 0;
  };
  const notePlayerGesture = () => {
    lastPlayerGestureAt = Date.now();
    window.postMessage({ sblNf: 'gesture' }, '*');
  };
  for (const ev of ['pointerdown', 'mousedown', 'mouseup', 'click', 'touchstart']) {
    window.addEventListener(ev, (e) => {
      if (!e.isTrusted) return;
      if (isSidebarOrEditable(e.target)) { noteSidebarUse(); return; }
      if (isNonPlaybackControl(e.target)) return;
      notePlayerGesture();
    }, true);
  }
  window.addEventListener('keydown', (e) => {
    if (!e.isTrusted) return;
    if (document.activeElement === sidebarFrame || isSidebarOrEditable(e.target)) { noteSidebarUse(); return; }
    if (!e.metaKey && !e.ctrlKey && !e.altKey && PLAYER_KEYS.has(e.code)) {
      notePlayerGesture();
    }
  }, true);
  window.addEventListener('blur', () => {
    setTimeout(() => { if (document.activeElement === sidebarFrame) noteSidebarUse(); }, 0);
  });

  const hasPlayerGesture = () => {
    if (document.activeElement === sidebarFrame) return false;
    if (!lastPlayerGestureAt || lastPlayerGestureAt <= lastSidebarAt) return false;
    return Date.now() - lastPlayerGestureAt < 1500;
  };

  const postSidebar = (data) => {
    if (!sidebarFrame?.contentWindow) return;
    try { sidebarFrame.contentWindow.postMessage({ sbl: 'host', ...data }, activeSidebarOrigin); }
    catch { sidebarFrame.contentWindow.postMessage({ sbl: 'host', ...data }, '*'); }
  };

  function setDocked(on) {
    sidebarOpen = on;
    document.documentElement.classList.toggle('sbl-docked', on);
    if (sidebarHost) sidebarHost.classList.toggle('sbl-hidden', !on);
    if (reopenBtn) {
      reopenBtn.hidden = on || !activeState;
      if (on) { unread = 0; paintBadge(); }
    }
    if (cornerPill) cornerPill.hidden = !!activeState || !adapter.currentVideo();
  }

  function paintBadge() {
    if (!reopenBtn) return;
    const b = reopenBtn.querySelector('.sbl-badge');
    if (!b) return;
    b.hidden = !unread;
    b.textContent = unread > 99 ? '99+' : String(unread);
  }

  function ensureReopen() {
    if (reopenBtn) return reopenBtn;
    reopenBtn = document.createElement('button');
    reopenBtn.id = 'sbl-reopen-btn';
    reopenBtn.type = 'button';
    reopenBtn.hidden = true;
    const img = document.createElement('img'); img.src = ICON_URL; img.alt = '';
    const txt = document.createElement('span'); txt.textContent = 'Sebelahan';
    const badge = document.createElement('span'); badge.className = 'sbl-badge'; badge.hidden = true;
    reopenBtn.append(img, txt, badge);
    reopenBtn.addEventListener('click', () => setDocked(true));
    document.documentElement.append(reopenBtn);
    return reopenBtn;
  }

  function buildSidebarUrl({ room = '', server = DEFAULT_SERVER, auth = false, local = false } = {}) {
    const base = local ? LOCAL_SIDEBAR_URL : `${server}/ext-sidebar`;
    const u = new URL(base);
    if (local) u.searchParams.set('server', server);
    u.searchParams.set('service', adapter.id);
    u.searchParams.set('extv', EXT_VERSION);
    if (room) u.searchParams.set('room', room);
    if (auth) u.searchParams.set('auth', '1');
    return u.href;
  }

  function mountSidebar({ room = '', server = DEFAULT_SERVER, auth = false, local = false } = {}) {
    ensureReopen();
    if (!sidebarHost) {
      sidebarHost = document.createElement('div');
      sidebarHost.id = 'sbl-sidebar-host';
      sidebarFrame = document.createElement('iframe');
      sidebarFrame.id = 'sbl-sidebar-iframe';
      sidebarFrame.allow = 'camera *; microphone *; clipboard-write *; autoplay *';
      sidebarHost.append(sidebarFrame);
      document.documentElement.append(sidebarHost);
    }
    const targetHref = buildSidebarUrl({ room, server, auth, local });
    if (sidebarFrame.src !== targetHref) {
      sidebarReady = false;
      activeSidebarOrigin = safeOrigin(targetHref);
      sidebarFrame.src = targetHref;
      clearTimeout(fallbackTimer);
      if (!local) {
        // Jika offline/terblokir CSP di situs tertentu, otomatis jatuh ke sidebar bawaan lokal.
        fallbackTimer = setTimeout(() => {
          if (!sidebarReady && sidebarFrame) mountSidebar({ room, server, auth, local: true });
        }, 4500);
      }
    }
    setDocked(true);
  }

  function unmountSidebar() {
    clearTimeout(fallbackTimer);
    controller?.destroy();
    controller = null;
    currentVideoId = null;
    roomVideo = null;
    activeState = null;
    setDocked(false);
    sidebarHost?.remove(); sidebarHost = null; sidebarFrame = null;
    if (reopenBtn) reopenBtn.hidden = true;
    scanNow();
  }

  function ensureController() {
    if (controller) return controller;
    controller = new Controller({
      send: (msg) => postSidebar({ action: 'send', msg, userGesture: msg?.t === 'play' ? true : undefined }),
      serverNow: () => Date.now() + serverOffset,
      mayControl: () => mayControl,
      allowUserAction: () => hasPlayerGesture(),
      reportBuffering: false,
      onBlocked: (on) => postSidebar({ action: 'blocked', on }),
      onDenied: () => postSidebar({ action: 'tell', text: 'Kontrol putar dikunci oleh host.' }),
    });
    return controller;
  }

  function attachPlayer(fresh = false) {
    if (!activeState || activeState.mode !== 'active') return;
    const cur = adapter.currentVideo();
    if (!cur) return;
    if (currentVideoId === cur.videoId && controller?.adapter) return;
    currentVideoId = cur.videoId;
    const c = ensureController();
    const playerAdapter = adapter.createPlayerAdapter();
    if (playerAdapter) c.attach(playerAdapter, cur.videoId, { fresh });
  }

  async function redirectToFilm(video) {
    if (redirecting || !video?.url || !video.videoId || video.service !== adapter.id) return;
    const cur = adapter.currentVideo();
    if (cur && cur.videoId === video.videoId) return;
    redirecting = true;
    if (activeState?.room) {
      await sendMsg({ type: 'SET_TAB_STATE', state: { ...activeState, mode: 'active', url: video.url, title: video.title || activeState.title || '', fresh: false } });
    }
    location.assign(video.url);
  }

  async function handleCreateClick(anchor, btn) {
    if (creating) return;
    creating = true;
    const labelEl = btn.querySelector('span');
    const oldText = labelEl?.textContent || 'Create Party';
    btn.disabled = true;
    if (labelEl) labelEl.textContent = 'Menyiapkan…';

    const cur = adapter.currentVideo();
    const rawTarget = anchor.videoUrl || cur?.url || '';
    const resolved = rawTarget ? resolveVideo(rawTarget) : null;
    const targetUrl = resolved?.videoId ? resolved.url : '';
    const title = anchor.title || cur?.title || '';

    // Party hanya boleh dibuat dengan URL film asli (memiliki videoId), tidak pernah dengan beranda /browse.
    if (targetUrl) {
      const onSameFilm = Boolean(cur && cur.videoId === resolved.videoId);
      const snap = onSameFilm ? adapter.createPlayerAdapter?.()?.read?.() : null;
      const playing = snap?.ready ? !!snap.playing : true;
      const position = snap?.ready && Number.isFinite(snap.position) ? snap.position : 0;
      const r = await sendMsg({ type: 'CREATE_PARTY', service: adapter.id, url: targetUrl, title, playing, position });
      creating = false;
      btn.disabled = false;
      if (labelEl) labelEl.textContent = oldText;

      if (r.status === 401) {
        activeState = { mode: 'needsAuth', service: adapter.id, url: targetUrl, title, server: r.server };
        mountSidebar({ server: r.server, auth: true });
        return;
      }
      if (!r.ok) {
        if (labelEl) { labelEl.textContent = r.error || 'Putar filmnya dulu'; setTimeout(() => { labelEl.textContent = oldText; }, 2400); }
        return;
      }
      activeState = r.state;
      roomVideo = r.video || null;
      mountSidebar({ room: r.room, server: r.server });
      // Mulai putar film langsung: klik tombol play kartu atau navigasi ke halaman tonton.
      if (!onSameFilm) {
        if (anchor.triggerPlay) anchor.triggerPlay();
        else location.assign(targetUrl);
      } else {
        attachPlayer(true);
        if (!snap?.ready) controller?.adapter?.play?.().catch(() => {});
      }
      return;
    }

    // Kartu belum memiliki URL /watch di DOM: tandai pendingCreate lalu putar filmnya dulu — party baru dibuat saat pemutar film terbuka.
    if (anchor.triggerPlay) {
      const arm = await sendMsg({ type: 'ARM_PENDING_CREATE', service: adapter.id, title });
      activeState = { mode: 'pendingCreate', service: adapter.id, title, server: arm?.server || DEFAULT_SERVER };
      creating = false;
      btn.disabled = false;
      if (labelEl) labelEl.textContent = oldText;
      anchor.triggerPlay();
      return;
    }

    creating = false;
    btn.disabled = false;
    if (labelEl) { labelEl.textContent = 'Putar filmnya dulu'; setTimeout(() => { labelEl.textContent = oldText; }, 2200); }
  }

  function makeCreateButton(anchor, extraClass = '') {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `sbl-create-btn${anchor.compact ? ' sbl-compact' : ''}${extraClass ? ` ${extraClass}` : ''}`;
    b.title = 'Buat party nonton bareng di Sebelahan';
    const img = document.createElement('img'); img.src = ICON_URL; img.alt = '';
    const span = document.createElement('span'); span.textContent = 'Create Party';
    b.append(img, span);
    b.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      handleCreateClick(anchor, b);
    });
    return b;
  }

  function syncCornerPill(hasInlineOnWatch) {
    const cur = adapter.currentVideo();
    if (!cur || activeState || hasInlineOnWatch) {
      if (cornerPill) cornerPill.hidden = true;
      return;
    }
    if (!cornerPill) {
      cornerPill = makeCreateButton({ videoUrl: cur.url, title: cur.title, compact: false }, 'sbl-corner-pill');
      document.documentElement.append(cornerPill);
    }
    cornerPill.hidden = false;
  }

  function scanNow() {
    let hasInlineOnWatch = false;
    const cur = adapter.currentVideo();
    try {
      for (const anchor of adapter.scanAnchors()) {
        if (!anchor.container || anchor.container.querySelector(':scope > .sbl-create-btn')) {
          if (cur && anchor.container?.querySelector(':scope > .sbl-create-btn')) hasInlineOnWatch = true;
          continue;
        }
        // Jangan tampilkan tombol pada elemen yang tidak punya film atau tombol putar film.
        const hasFilmTarget = Boolean((anchor.videoUrl && resolveVideo(anchor.videoUrl)?.videoId) || cur?.videoId || anchor.triggerPlay);
        if (!hasFilmTarget) continue;
        const btn = makeCreateButton(anchor);
        if (anchor.insertAfter && anchor.insertAfter.parentElement === anchor.container) {
          anchor.insertAfter.insertAdjacentElement('afterend', btn);
        } else {
          anchor.container.append(btn);
        }
        if (cur) hasInlineOnWatch = true;
      }
    } catch { /* jaga agar galat DOM provider tidak menjatuhkan observer */ }
    syncCornerPill(hasInlineOnWatch);
  }

  const scheduleScan = () => {
    if (scanTimer) return;
    scanTimer = setTimeout(() => { scanTimer = 0; scanNow(); }, 180);
  };

  async function checkTabState() {
    const { state, server } = await sendMsg({ type: 'GET_TAB_STATE' });
    if (!state) return;
    const cur = adapter.currentVideo();
    if (state.mode === 'pendingCreate' && cur?.videoId) {
      const r = await sendMsg({ type: 'CREATE_PARTY', service: adapter.id, url: cur.url, title: state.title || cur.title, playing: true, position: 0, locked: state.locked });
      if (r.ok) {
        activeState = r.state;
        roomVideo = r.video || null;
        mountSidebar({ room: r.room, server: r.server });
        attachPlayer(true);
      } else if (r.status === 401) {
        activeState = { mode: 'needsAuth', service: adapter.id, url: cur.url, title: state.title || cur.title, server: r.server };
        mountSidebar({ server: r.server, auth: true });
      }
      return;
    }
    if (state.mode === 'active' && state.room) {
      activeState = state;
      isHost = state.role === 'host';
      const stateHit = state.url ? resolveVideo(state.url) : null;
      if (stateHit?.videoId && stateHit.service === adapter.id) {
        if (!cur?.videoId) {
          // Tab masih di beranda /browse padahal party sudah punya film -> langsung alihkan ke filmnya.
          redirectToFilm({ ...stateHit, title: state.title || '' });
          return;
        }
        if (cur.videoId !== stateHit.videoId) {
          if (state.role === 'host') {
            // Host sengaja berpindah ke film/episode baru -> perbarui state tab agar semua tamu ikut beralih saat tersambung.
            activeState = { ...state, url: cur.url, title: cur.title || state.title || '' };
            sendMsg({ type: 'SET_TAB_STATE', state: activeState });
          } else {
            redirectToFilm({ ...stateHit, title: state.title || '' });
            return;
          }
        }
      }
      mountSidebar({ room: state.room, server: state.server || server });
      attachPlayer(!!state.fresh);
    } else if (state.mode === 'needsAuth') {
      const me = await sendMsg({ type: 'GET_ME', server: state.server || server });
      if (me?.user) {
        const rawTarget = state.url || cur?.url || '';
        const resolved = rawTarget ? resolveVideo(rawTarget) : null;
        if (resolved?.videoId) {
          const r = await sendMsg({ type: 'CREATE_PARTY', service: adapter.id, url: resolved.url, title: state.title || cur?.title || '', playing: true, position: 0, locked: state.locked, server: state.server || server });
          if (r.ok) {
            activeState = r.state;
            roomVideo = r.video || null;
            mountSidebar({ room: r.room, server: r.server });
            attachPlayer(true);
            return;
          }
        }
        await sendMsg({ type: 'SET_TAB_STATE', state: null });
        return;
      }
      activeState = state;
      mountSidebar({ server: state.server || server, auth: true });
    }
  }

  async function onUrlChange() {
    if (location.href === lastUrl) return;
    lastUrl = location.href;
    redirecting = false;
    scheduleScan();
    const cur = adapter.currentVideo();
    if (activeState?.mode === 'pendingCreate' && cur?.videoId) {
      await checkTabState();
      return;
    }
    if (activeState?.mode === 'active' && cur?.videoId) {
      // Host mulai memutar film atau berpindah ke episode/film lain: langsung kabari ruang & alihkan semua tamu ke film ini!
      if (mayControl && (!roomVideo?.videoId || cur.videoId !== roomVideo.videoId)) {
        roomVideo = { service: adapter.id, url: cur.url, videoId: cur.videoId, title: cur.title };
        activeState = { ...activeState, url: cur.url, title: cur.title || activeState.title || '' };
        sendMsg({ type: 'SET_TAB_STATE', state: activeState });
        postSidebar({ action: 'send', msg: { t: 'video', url: cur.url, title: cur.title } });
      }
      attachPlayer(false);
    }
  }

  // Pesan dari Sidebar iframe (baik live dari sebelahan.com/ext-sidebar maupun cadangan lokal)
  window.addEventListener('message', async (e) => {
    if (e.source !== sidebarFrame?.contentWindow || (activeSidebarOrigin !== '*' && e.origin !== activeSidebarOrigin) || !e.data || e.data.sbl !== 'sidebar') return;
    const m = e.data;
    if (m.action === 'ready') {
      sidebarReady = true;
      clearTimeout(fallbackTimer);
    } else if (m.action === 'sidebarInteract') {
      noteSidebarUse();
    } else if (m.action === 'reqTicket') {
      const r = await sendMsg({ type: 'GET_TICKET', server: activeState?.server || DEFAULT_SERVER });
      postSidebar({ action: 'resTicket', reqId: m.reqId, ticket: r.ok ? r.ticket : null });
    } else if (m.action === 'openLogin') {
      sendMsg({ type: 'OPEN_LOGIN', server: activeState?.server || DEFAULT_SERVER });
    } else if (m.action === 'clearState') {
      sendMsg({ type: 'SET_TAB_STATE', state: null });
    } else if (m.action === 'hide') {
      setDocked(false);
    } else if (m.action === 'unblock') {
      controller?.unblock();
    } else if (m.action === 'clock') {
      serverOffset = m.offset || 0;
    } else if (m.action === 'perm') {
      mayControl = !!m.mayControl;
      if (typeof m.isHost === 'boolean') isHost = m.isHost;
    } else if (m.action === 'chat' && !sidebarOpen) {
      unread++; paintBadge();
    } else if (m.action === 'joined') {
      mayControl = !!m.mayControl;
      isHost = typeof m.isHost === 'boolean' ? m.isHost : activeState?.role === 'host';
      if (Number.isFinite(m.serverOffset)) serverOffset = m.serverOffset;
      roomVideo = m.video || roomVideo;
      const cur = adapter.currentVideo();
      // 1. Host sedang memutar film yang berbeda (atau ruang belum punya film) -> sinkronkan film host ke seluruh party!
      if (isHost && mayControl && cur?.videoId && (!m.video?.videoId || m.video.videoId !== cur.videoId)) {
        roomVideo = { service: adapter.id, url: cur.url, videoId: cur.videoId, title: cur.title };
        if (activeState) {
          activeState = { ...activeState, role: 'host', url: cur.url, title: cur.title || activeState.title || '' };
          sendMsg({ type: 'SET_TAB_STATE', state: activeState });
        }
        postSidebar({ action: 'send', msg: { t: 'video', url: cur.url, title: cur.title } });
      } else if (m.video?.videoId && m.video.service === adapter.id && (!cur || cur.videoId !== m.video.videoId)) {
        // 2. Tamu (atau tab masih di beranda /browse) -> langsung alihkan otomatis ke film yang sedang ditonton party!
        redirectToFilm(m.video);
        return;
      }
      attachPlayer(!!activeState?.fresh);
      if (activeState) activeState.fresh = false;
      controller?.resetReports();
      // Saat sambung ulang WebSocket dengan revisi putar yang sama, jangan paksa jeda/putar ulang pemutar yang sudah berjalan mulus.
      const sameRev = m.again && controller?.playback && m.playback && controller.playback.rev === m.playback.rev;
      if (!sameRev) controller?.setPlayback(m.playback, { force: true });
    } else if (m.action === 'playback') {
      controller?.setPlayback(m.playback, { mine: m.mine, force: m.force });
    } else if (m.action === 'video') {
      roomVideo = m.video || roomVideo;
      const cur = adapter.currentVideo();
      if (m.video?.videoId && m.video.service === adapter.id && (!cur || cur.videoId !== m.video.videoId)) {
        redirectToFilm(m.video);
      } else {
        attachPlayer(false);
        controller?.setPlayback(m.playback, { force: true });
      }
    } else if (m.action === 'ended' && m.reason === 'leave') {
      unmountSidebar();
    }
  });

  // Pesan dari Background (misalnya setelah pengguna selesai login Sebelahan di tab baru atau saat tab baru bergabung ke party)
  ext.runtime.onMessage.addListener((msg) => {
    if (msg?.type === 'SYNC_TAB_STATE' && !activeState) {
      checkTabState();
      return;
    }
    if (msg?.type === 'AUTH_UPDATED' && activeState?.mode === 'needsAuth') {
      const cur = adapter.currentVideo();
      const rawTarget = activeState.url || cur?.url || '';
      const resolved = rawTarget ? resolveVideo(rawTarget) : null;
      if (!resolved?.videoId) return;
      sendMsg({ type: 'CREATE_PARTY', service: adapter.id, url: resolved.url, title: activeState.title || cur?.title || '', playing: true, position: 0 })
        .then((r) => {
          if (!r.ok) return;
          activeState = r.state;
          roomVideo = r.video || null;
          postSidebar({ action: 'start', room: r.room, server: r.server });
          attachPlayer(true);
        });
    }
  });

  // Pantau perubahan DOM & SPA routing
  const mo = new MutationObserver(scheduleScan);
  mo.observe(document.documentElement, { childList: true, subtree: true });
  setInterval(onUrlChange, 700);
  window.addEventListener('popstate', onUrlChange);

  scanNow();
  checkTabState();
}
