export async function post(url, body = {}) {
  let r;
  try { r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); } catch { return { ok: false, error: 'Server tidak bisa dihubungi. Periksa koneksimu, lalu coba lagi.' }; }
  const data = await r.json().catch(() => ({}));
  return r.ok ? { ok: true, ...data } : { ok: false, status: r.status, field: data.field, error: data.error || 'Ada masalah di server kami. Coba lagi sebentar lagi.' };
}
export const get = async (url) => { try { const r = await fetch(url); return { status: r.status, ...(await r.json()) }; } catch { return { status: 0 }; } };
/** Hanya alamat di situs ini yang boleh jadi tujuan setelah masuk. */
export function nextPage(fallback = '/start') {
  const v = new URLSearchParams(location.search).get('next') || '';
  try { const u = new URL(v, location.origin); return v.startsWith('/') && u.origin === location.origin ? u.pathname + u.search : fallback; } catch { return fallback; }
}
export const el = (tag, props = {}, ...kids) => { const { attrs, asli, ...rest } = props; const e = Object.assign(document.createElement(tag), rest); if (asli) e.translate = false; for (const [k, v] of Object.entries(attrs || {})) e.setAttribute(k, v); e.append(...kids); return e; };
