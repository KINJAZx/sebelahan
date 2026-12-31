// Content script utama di 8 situs provider streaming:
// 1. Menyisipkan tombol [Logo Sebelahan] Create Party di samping tombol (+) pada kartu/modal/halaman film.
// 2. Saat diklik, langsung memutar film & memunculkan sidebar Sebelahan (360px) di kanan layar.
// 3. Menjalankan shared/controller.js agar play/pause/maju/mundur otomatis sinkron & tercatat di chat.
import { DEFAULT_SERVER, ext, sendMsg } from '../lib/api.js';
import { Controller } from '../../shared/controller.js';
import { resolveVideo } from '../../shared/services.js';
import { getProviderAdapter } from '../providers/index.js';

const adapter = getProviderAdapter();
if (adapter) {
  adapter.init();
  const ICON_URL = ext.runtime.getURL('icons/icon-48.png');
  const SIDEBAR_URL = ext.runtime.getURL('sidebar/sidebar.html');
  const SIDEBAR_ORIGIN = (() => {
    try { const o = new URL(SIDEBAR_URL).origin; return o && o !== 'null' ? o : '*'; } catch { return '*'; }
  })();

  let sidebarHost = null, sidebarFrame = null, reopenBtn = null, cornerPill = null;
  let sidebarOpen = false, unread = 0;
  let activeState = null, serverOffset = 0, mayControl = true;
  let controller = null, currentVideoId = null, lastUrl = location.href;
  let scanTimer = 0, creating = false;

  const postSidebar = (data) => sidebarFrame?.contentWindow?.postMessage({ sbl: 'host', ...data }, SIDEBAR_ORIGIN);

  function setDocked(on) {
    sidebarOpen = on;
    document.documentElement.classList.toggle('sbl-docked', on);
    if (sidebarHost) sidebarHost.classList.toggle('sbl-hidden', !on);
    if (reopenBtn) {
      reopenBtn.hidden = on || !activeState;
      if (on) { unread = 0; paintBadge(); }
    }
    if (cornerPill) cornerPill.hidden = !!activeState;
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

  function mountSidebar({ room = '', server = DEFAULT_SERVER, auth = false } = {}) {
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
    const u = new URL(SIDEBAR_URL);
    u.searchParams.set('server', server);
    u.searchParams.set('service', adapter.id);
    if (room) u.searchParams.set('room', room);
    if (auth) u.searchParams.set('auth', '1');
    if (sidebarFrame.src !== u.href) sidebarFrame.src = u.href;
    setDocked(true);
  }

  function unmountSidebar() {
    controller?.destroy();
    controller = null;
    currentVideoId = null;
    activeState = null;
    setDocked(false);
    sidebarHost?.remove(); sidebarHost = null; sidebarFrame = null;
    if (reopenBtn) reopenBtn.hidden = true;
    scanNow();
  }

  function ensureController() {
    if (controller) return controller;
    controller = new Controller({
      send: (msg) => postSidebar({ action: 'send', msg }),
      serverNow: () => Date.now() + serverOffset,
      mayControl: () => mayControl,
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

  async function handleCreateClick(anchor, btn) {
    if (creating) return;
    creating = true;
    const labelEl = btn.querySelector('span');
    const oldText = labelEl?.textContent || 'Create Party';
    btn.disabled = true;
    if (labelEl) labelEl.textContent = 'Menyiapkan…';

    const cur = adapter.currentVideo();
    const targetUrl = anchor.videoUrl || cur?.url || '';
    const title = anchor.title || cur?.title || '';

    if (targetUrl) {
      const r = await sendMsg({ type: 'CREATE_PARTY', service: adapter.id, url: targetUrl, title, playing: true, position: 0 });
      creating = false;
      btn.disabled = false;
      if (labelEl) labelEl.textContent = oldText;

      if (r.status === 401) {
        activeState = { mode: 'needsAuth', service: adapter.id, url: targetUrl, title, server: r.server };
        mountSidebar({ server: r.server, auth: true });
        return;
      }
      if (!r.ok) {
        if (labelEl) { labelEl.textContent = 'Gagal, coba lagi'; setTimeout(() => { labelEl.textContent = oldText; }, 2200); }
        return;
      }
      activeState = r.state;
      mountSidebar({ room: r.room, server: r.server });
      // Mulai putar film langsung: klik tombol play kartu atau navigasi ke halaman tonton.
      if (!cur || cur.url !== targetUrl) {
        if (anchor.triggerPlay) anchor.triggerPlay();
        else location.assign(targetUrl);
      } else {
        attachPlayer(true);
        controller?.adapter?.play?.().catch(() => {});
      }
      return;
    }

    // Jika kartu tidak punya URL langsung di DOM: tandai pendingCreate lalu klik tombol Play bawaan provider.
    await sendMsg({ type: 'ARM_PENDING_CREATE', service: adapter.id, title });
    creating = false;
    btn.disabled = false;
    if (labelEl) labelEl.textContent = oldText;
    if (anchor.triggerPlay) anchor.triggerPlay();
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
    if (state.mode === 'pendingCreate' && cur) {
      const r = await sendMsg({ type: 'CREATE_PARTY', service: adapter.id, url: cur.url, title: state.title || cur.title, playing: true, position: 0, locked: state.locked });
      if (r.ok) {
        activeState = r.state;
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
      mountSidebar({ room: state.room, server: state.server || server });
      attachPlayer(!!state.fresh);
    } else if (state.mode === 'needsAuth') {
      const me = await sendMsg({ type: 'GET_ME', server: state.server || server });
      if (me?.user) {
        const targetUrl = state.url || cur?.url || '';
        if (targetUrl) {
          const r = await sendMsg({ type: 'CREATE_PARTY', service: adapter.id, url: targetUrl, title: state.title || cur?.title || '', playing: true, position: 0, locked: state.locked, server: state.server || server });
          if (r.ok) {
            activeState = r.state;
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
    scheduleScan();
    const cur = adapter.currentVideo();
    if (activeState?.mode === 'pendingCreate' && cur) {
      await checkTabState();
      return;
    }
    if (activeState?.mode === 'active' && cur) {
      if (currentVideoId && cur.videoId !== currentVideoId && mayControl) {
        // Host/pengguna pindah ke episode atau video lain: kabari seluruh ruang.
        postSidebar({ action: 'send', msg: { t: 'video', url: cur.url, title: cur.title } });
      }
      attachPlayer(false);
    }
  }

  // Pesan dari Sidebar iframe
  window.addEventListener('message', (e) => {
    if (e.source !== sidebarFrame?.contentWindow || (SIDEBAR_ORIGIN !== '*' && e.origin !== SIDEBAR_ORIGIN) || !e.data || e.data.sbl !== 'sidebar') return;
    const m = e.data;
    if (m.action === 'hide') setDocked(false);
    else if (m.action === 'unblock') controller?.unblock();
    else if (m.action === 'clock') serverOffset = m.offset || 0;
    else if (m.action === 'perm') mayControl = !!m.mayControl;
    else if (m.action === 'chat' && !sidebarOpen) { unread++; paintBadge(); }
    else if (m.action === 'joined') {
      mayControl = !!m.mayControl;
      if (Number.isFinite(m.serverOffset)) serverOffset = m.serverOffset;
      attachPlayer(!!activeState?.fresh);
      if (activeState) activeState.fresh = false;
      controller?.resetReports();
      controller?.setPlayback(m.playback, { force: true });
    } else if (m.action === 'playback') {
      controller?.setPlayback(m.playback, { mine: m.mine, force: m.force });
    } else if (m.action === 'video') {
      const cur = adapter.currentVideo();
      if (m.video?.url && m.video.service === adapter.id && (!cur || cur.videoId !== m.video.videoId)) {
        location.assign(m.video.url);
      } else {
        attachPlayer(false);
        controller?.setPlayback(m.playback, { force: true });
      }
    } else if (m.action === 'ended' && m.reason === 'leave') {
      unmountSidebar();
    }
  });

  // Pesan dari Background (misalnya setelah pengguna selesai login Sebelahan di tab baru)
  ext.runtime.onMessage.addListener((msg) => {
    if (msg?.type === 'AUTH_UPDATED' && activeState?.mode === 'needsAuth') {
      const cur = adapter.currentVideo();
      const targetUrl = activeState.url || cur?.url || '';
      sendMsg({ type: 'CREATE_PARTY', service: adapter.id, url: targetUrl, title: activeState.title || cur?.title || '', playing: true, position: 0 })
        .then((r) => {
          if (!r.ok) return;
          activeState = r.state;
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
