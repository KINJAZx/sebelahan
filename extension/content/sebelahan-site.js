// Jembatan ringan di situs Sebelahan: menandai ekstensi aktif, menyelaraskan sesi login (wajib untuk Safari ITP), dan meneruskan klik "Ikut party".
import { ext, isBrowserApi, sendMsg } from '../lib/api.js';

const VERSION = ext.runtime.getManifest().version;
document.documentElement.dataset.sebelahanExt = VERSION;
sendMsg({ type: 'SET_SERVER', server: location.origin });

async function syncSiteAuth(force = false) {
  try {
    const meRes = await fetch('/api/saya', { credentials: 'same-origin' });
    if (!meRes.ok) return { ok: false, user: null };
    const { user } = await meRes.json();
    if (user === null) {
      await sendMsg({ type: 'SAVE_EXT_AUTH', server: location.origin, user: null, token: null });
      return { ok: true, user: null };
    }
    if (!user?.id) return { ok: false, user: null };
    if (!force) {
      const cek = await sendMsg({ type: 'CHECK_EXT_AUTH', server: location.origin, userId: user.id });
      if (cek?.valid) return { ok: true, user };
    }
    const sesRes = await fetch('/api/ext/session', { method: 'POST', credentials: 'same-origin' });
    if (!sesRes.ok) return { ok: false, user: null };
    const { user: u, token } = await sesRes.json();
    if (!u?.id || !token) return { ok: false, user: null };
    await sendMsg({ type: 'SAVE_EXT_AUTH', server: location.origin, user: u, token });
    return { ok: true, user: u, token };
  } catch {
    return { ok: false, user: null };
  }
}

syncSiteAuth(false);
window.addEventListener('focus', () => { syncSiteAuth(false); });

if (isBrowserApi) {
  ext.runtime.onMessage.addListener((msg) => {
    if (msg?.type === 'REQUEST_SITE_AUTH') return syncSiteAuth(true);
    return undefined;
  });
} else {
  ext.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.type === 'REQUEST_SITE_AUTH') {
      syncSiteAuth(true).then(sendResponse);
      return true;
    }
  });
}

window.addEventListener('message', async (e) => {
  if (e.source !== window || !e.data || typeof e.data !== 'object') return;
  if (e.data.type === 'SEBELAHAN_EXT_PING') {
    window.postMessage({ type: 'SEBELAHAN_EXT_PONG', version: VERSION }, location.origin);
    return;
  }
  if (e.data.type === 'SEBELAHAN_EXT_JOIN' && e.data.room && e.data.url) {
    await syncSiteAuth(false);
    const r = await sendMsg({ type: 'START_JOIN', room: e.data.room, url: e.data.url, service: e.data.service, title: e.data.title || '', server: location.origin });
    window.postMessage({ type: 'SEBELAHAN_EXT_JOINED', reqId: e.data.reqId, ok: !!r.ok }, location.origin);
  }
});
