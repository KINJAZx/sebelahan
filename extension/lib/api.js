// Pembungkus ringan API ekstensi agar identik di Chrome, Edge, Brave, dan Safari (MV3).
export const ext = globalThis.browser || globalThis.chrome;
export const DEFAULT_SERVER = 'https://sebelahan.com';

export function sendMsg(msg) {
  return new Promise((resolve) => {
    try {
      const p = ext.runtime.sendMessage(msg, (res) => {
        if (ext.runtime?.lastError) resolve({ ok: false, error: ext.runtime.lastError.message });
        else resolve(res ?? { ok: false });
      });
      if (p && typeof p.then === 'function') p.then((res) => resolve(res ?? { ok: false })).catch((e) => resolve({ ok: false, error: String(e?.message || e) }));
    } catch (e) {
      resolve({ ok: false, error: String(e?.message || e) });
    }
  });
}

export function storageGet(keys) {
  return new Promise((resolve) => {
    try {
      const p = ext.storage.local.get(keys, (res) => resolve(res || {}));
      if (p && typeof p.then === 'function') p.then((res) => resolve(res || {})).catch(() => resolve({}));
    } catch { resolve({}); }
  });
}

export function storageSet(items) {
  return new Promise((resolve) => {
    try {
      const p = ext.storage.local.set(items, () => resolve());
      if (p && typeof p.then === 'function') p.then(() => resolve()).catch(() => resolve());
    } catch { resolve(); }
  });
}

export function storageRemove(keys) {
  return new Promise((resolve) => {
    try {
      const p = ext.storage.local.remove(keys, () => resolve());
      if (p && typeof p.then === 'function') p.then(() => resolve()).catch(() => resolve());
    } catch { resolve(); }
  });
}

export function tabsCreate(opts) {
  return new Promise((resolve, reject) => {
    try {
      const p = ext.tabs.create(opts, (tab) => (ext.runtime?.lastError ? reject(new Error(ext.runtime.lastError.message)) : resolve(tab)));
      if (p && typeof p.then === 'function') p.then(resolve, reject);
    } catch (e) { reject(e); }
  });
}

export function tabsSend(tabId, msg) {
  return new Promise((resolve) => {
    try {
      const p = ext.tabs.sendMessage(tabId, msg, (res) => resolve(res ?? null));
      if (p && typeof p.then === 'function') p.then((res) => resolve(res ?? null)).catch(() => resolve(null));
    } catch { resolve(null); }
  });
}
