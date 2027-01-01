// Service Worker / Background Ekstensi Sebelahan (MV3 — kompatibel Chrome, Edge, Brave, dan Safari).
import { DEFAULT_SERVER, ext, isBrowserApi, storageGet, storageRemove, storageSet, tabsCreate, tabsQuery, tabsSend } from './lib/api.js';

const TAB_TTL = 6 * 3600 * 1000;
const tabKey = (id) => `tab_${id}`;
const authKey = (server) => `auth_${server}`;
const isServerOrigin = (u) => {
  try {
    const x = new URL(u);
    return x.origin === DEFAULT_SERVER || x.origin === 'https://www.sebelahan.com' || x.hostname === 'localhost' || x.hostname === '127.0.0.1';
  } catch { return false; }
};

async function getServer() {
  const { server } = await storageGet(['server']);
  return isServerOrigin(server) ? server : DEFAULT_SERVER;
}

async function getAuth(server) {
  const k = authKey(server);
  const data = await storageGet([k]);
  return data[k] || null;
}

async function saveAuth(server, auth) {
  const k = authKey(server);
  if (!auth?.token) return storageRemove([k]);
  await storageSet({ [k]: { token: auth.token, userId: auth.user?.id || auth.userId || '', updatedAt: Date.now() } });
}

async function getTabState(tabId) {
  if (tabId == null) return null;
  const k = tabKey(tabId);
  const data = await storageGet([k]);
  const s = data[k];
  if (!s) return null;
  if (Date.now() - (s.updatedAt || 0) > TAB_TTL) { await storageRemove([k]); return null; }
  return s;
}

async function setTabState(tabId, state) {
  if (tabId == null) return;
  const k = tabKey(tabId);
  if (!state) return storageRemove([k]);
  await storageSet({ [k]: { ...state, updatedAt: Date.now() } });
}

async function rawApi(server, path, opts = {}, token = null) {
  const headers = {
    'x-sebelahan-ext': '1',
    ...(opts.body ? { 'content-type': 'application/json' } : {}),
    ...(token ? { authorization: `Bearer ${token}` } : {}),
    ...(opts.headers || {}),
  };
  const res = await fetch(`${server}${path}`, { credentials: 'include', ...opts, headers });
  let body = {};
  try { body = await res.json(); } catch { /* abaikan */ }
  return { ok: res.ok, status: res.status, body };
}

/** Di Safari, ITP menahan cookie lintas-situs dari background.js; tarik token sesi dari tab sebelahan.com yang sedang terbuka. */
async function syncFromOpenTab(server) {
  const patterns = server === DEFAULT_SERVER || server === 'https://www.sebelahan.com'
    ? ['https://sebelahan.com/*', 'https://www.sebelahan.com/*']
    : [`${server}/*`];
  const tabs = await tabsQuery({ url: patterns });
  for (const t of tabs) {
    if (t.id == null) continue;
    const res = await tabsSend(t.id, { type: 'REQUEST_SITE_AUTH' });
    if (res?.token && res?.user) {
      await saveAuth(server, { token: res.token, user: res.user });
      return res.token;
    }
  }
  return null;
}

async function api(server, path, opts = {}) {
  const stored = await getAuth(server);
  let r = await rawApi(server, path, opts, stored?.token || null);
  const needsSync = r.status === 401 || (path === '/api/ext/me' && r.ok && r.body?.user === null);
  if (needsSync) {
    const freshToken = await syncFromOpenTab(server);
    if (freshToken) r = await rawApi(server, path, opts, freshToken);
    else if (stored?.token && (await getAuth(server))?.token === stored.token) await saveAuth(server, null);
  }
  return r;
}

const waitingLogin = new Set();

ext.runtime.onInstalled.addListener(async ({ reason }) => {
  if (reason !== 'update') return;
  const server = await getServer();
  if (!(await getAuth(server))?.token) await syncFromOpenTab(server);
});

function notifyWaiting(user) {
  if (!user || !waitingLogin.size) return;
  for (const targetId of [...waitingLogin]) {
    waitingLogin.delete(targetId);
    tabsSend(targetId, { type: 'AUTH_UPDATED', user });
  }
}

ext.tabs?.onRemoved?.addListener((tabId) => {
  waitingLogin.delete(tabId);
  setTabState(tabId, null);
});

ext.tabs?.onUpdated?.addListener(async (tabId, changeInfo, tab) => {
  if (changeInfo.status !== 'complete' || !waitingLogin.size || !tab?.url) return;
  const server = await getServer();
  if (!tab.url.startsWith(server)) return;
  const synced = await tabsSend(tabId, { type: 'REQUEST_SITE_AUTH' });
  if (synced?.user) return notifyWaiting(synced.user);
  const me = await api(server, '/api/ext/me').catch(() => null);
  if (me?.ok && me.body?.user) notifyWaiting(me.body.user);
});

async function handleMessage(msg, sender) {
  const tabId = msg.tabId ?? sender?.tab?.id ?? null;
  const server = msg.server && isServerOrigin(msg.server) ? new URL(msg.server).origin : await getServer();

  switch (msg?.type) {
    case 'PING':
      return { ok: true, version: ext.runtime.getManifest().version, server };

    case 'SET_SERVER':
      if (isServerOrigin(msg.server)) await storageSet({ server: new URL(msg.server).origin });
      return { ok: true, server: await getServer() };

    case 'CHECK_EXT_AUTH': {
      const a = await getAuth(server);
      return { ok: true, valid: Boolean(a?.token && a.userId && a.userId === msg.userId) };
    }

    case 'SAVE_EXT_AUTH': {
      const old = await getAuth(server);
      if (!msg.user || !msg.token) {
        if (old?.token) rawApi(server, '/api/ext/logout', { method: 'POST' }, old.token).catch(() => {});
        await saveAuth(server, null);
        return { ok: true };
      }
      await saveAuth(server, { token: msg.token, user: msg.user });
      notifyWaiting(msg.user);
      return { ok: true };
    }

    case 'GET_ME': {
      const r = await api(server, '/api/ext/me');
      return { ok: r.ok, status: r.status, user: r.body.user || null, server };
    }

    case 'GET_TICKET': {
      const r = await api(server, '/api/ext/ticket', { method: 'POST' });
      if (!r.ok) return { ok: false, status: r.status, error: r.body.error || 'Masuk ke Sebelahan dulu.', server };
      return { ok: true, ticket: r.body.ticket, user: r.body.user, server };
    }

    case 'CREATE_PARTY': {
      const payload = {
        ...(msg.url ? { url: msg.url } : { service: msg.service }),
        ...(msg.title ? { title: msg.title } : {}),
        playing: msg.playing !== false,
        position: Number.isFinite(msg.position) ? msg.position : 0,
        locked: !!msg.locked,
      };
      const r = await api(server, '/api/ext/party', { method: 'POST', body: JSON.stringify(payload) });
      if (r.status === 401) {
        if (tabId != null) {
          await setTabState(tabId, { mode: 'needsAuth', service: msg.service, url: msg.url || '', title: msg.title || '', locked: !!msg.locked, server });
        }
        return { ok: false, status: 401, error: r.body.error || 'Masuk ke Sebelahan dulu.', server, loginUrl: `${server}/sign-in` };
      }
      if (!r.ok) return { ok: false, status: r.status, error: r.body.error || 'Gagal membuat party.', server };
      const state = { mode: 'active', role: 'host', room: r.body.room, service: msg.service || r.body.video?.service, url: r.body.video?.url || msg.url || '', title: r.body.video?.title || msg.title || '', server, fresh: true };
      if (tabId != null) await setTabState(tabId, state);
      return { ok: true, room: r.body.room, video: r.body.video, server, state };
    }

    case 'ARM_PENDING_CREATE': {
      if (tabId != null) {
        await setTabState(tabId, { mode: 'pendingCreate', service: msg.service, title: msg.title || '', locked: !!msg.locked, server });
      }
      return { ok: true, server };
    }

    case 'START_JOIN': {
      const targetServer = msg.server && isServerOrigin(msg.server) ? new URL(msg.server).origin : server;
      await storageSet({ server: targetServer });
      const tab = await tabsCreate({ url: msg.url, active: true });
      await setTabState(tab.id, { mode: 'active', role: 'guest', room: msg.room, service: msg.service, url: msg.url, title: msg.title || '', server: targetServer, fresh: false });
      tabsSend(tab.id, { type: 'SYNC_TAB_STATE' });
      return { ok: true, tabId: tab.id };
    }

    case 'GET_TAB_STATE': {
      const state = await getTabState(tabId);
      return { ok: true, state, server: state?.server || server };
    }

    case 'SET_TAB_STATE': {
      await setTabState(tabId, msg.state || null);
      return { ok: true };
    }

    case 'OPEN_LOGIN': {
      if (tabId != null) waitingLogin.add(tabId);
      const url = `${server}/account`;
      await tabsCreate({ url, active: true });
      return { ok: true };
    }

    case 'OPEN_URL': {
      if (typeof msg.url === 'string' && /^https?:\/\//i.test(msg.url)) await tabsCreate({ url: msg.url, active: msg.active !== false });
      return { ok: true };
    }

    default:
      return { ok: false, error: 'unknown' };
  }
}

if (isBrowserApi) {
  ext.runtime.onMessage.addListener((msg, sender) =>
    handleMessage(msg, sender).catch((err) => ({ ok: false, error: err?.message || 'Galat ekstensi.' }))
  );
} else {
  ext.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    handleMessage(msg, sender)
      .then((res) => sendResponse(res))
      .catch((err) => sendResponse({ ok: false, error: err?.message || 'Galat ekstensi.' }));
    return true;
  });
}
