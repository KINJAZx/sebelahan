// Pembungkus ringan API ekstensi agar identik di Chrome, Edge, Brave, dan Safari (MV3).
export const isBrowserApi = typeof globalThis.browser !== 'undefined' && !!globalThis.browser?.runtime;
export const ext = isBrowserApi ? globalThis.browser : globalThis.chrome;
export const DEFAULT_SERVER = 'https://sebelahan.com';

export function sendMsg(msg) {
  if (isBrowserApi) {
    return ext.runtime.sendMessage(msg).then((res) => res ?? { ok: false }).catch((e) => ({ ok: false, error: String(e?.message || e) }));
  }
  return new Promise((resolve) => {
    try {
      ext.runtime.sendMessage(msg, (res) => {
        if (ext.runtime?.lastError) resolve({ ok: false, error: ext.runtime.lastError.message });
        else resolve(res ?? { ok: false });
      });
    } catch (e) {
      resolve({ ok: false, error: String(e?.message || e) });
    }
  });
}

export function storageGet(keys) {
  if (isBrowserApi) {
    return ext.storage.local.get(keys).then((res) => res || {}).catch(() => ({}));
  }
  return new Promise((resolve) => {
    try {
      ext.storage.local.get(keys, (res) => resolve(res || {}));
    } catch { resolve({}); }
  });
}

export function storageSet(items) {
  if (isBrowserApi) {
    return ext.storage.local.set(items).catch(() => {});
  }
  return new Promise((resolve) => {
    try {
      ext.storage.local.set(items, () => resolve());
    } catch { resolve(); }
  });
}

export function storageRemove(keys) {
  if (isBrowserApi) {
    return ext.storage.local.remove(keys).catch(() => {});
  }
  return new Promise((resolve) => {
    try {
      ext.storage.local.remove(keys, () => resolve());
    } catch { resolve(); }
  });
}

export function tabsCreate(opts) {
  if (isBrowserApi) return ext.tabs.create(opts);
  return new Promise((resolve, reject) => {
    try {
      ext.tabs.create(opts, (tab) => (ext.runtime?.lastError ? reject(new Error(ext.runtime.lastError.message)) : resolve(tab)));
    } catch (e) { reject(e); }
  });
}

export function tabsSend(tabId, msg) {
  if (isBrowserApi) {
    return ext.tabs.sendMessage(tabId, msg).then((res) => res ?? null).catch(() => null);
  }
  return new Promise((resolve) => {
    try {
      ext.tabs.sendMessage(tabId, msg, (res) => resolve(res ?? null));
    } catch { resolve(null); }
  });
}

export function tabsQuery(queryInfo) {
  if (isBrowserApi) {
    return ext.tabs.query(queryInfo).then((tabs) => tabs || []).catch(() => []);
  }
  return new Promise((resolve) => {
    try {
      ext.tabs.query(queryInfo, (tabs) => resolve(tabs || []));
    } catch { resolve([]); }
  });
}
