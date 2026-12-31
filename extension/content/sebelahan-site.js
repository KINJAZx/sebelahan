// Jembatan ringan di situs Sebelahan: menandai ekstensi aktif dan meneruskan klik "Ikut party" ke tab provider.
import { ext, sendMsg } from '../lib/api.js';

const VERSION = ext.runtime.getManifest().version;
document.documentElement.dataset.sebelahanExt = VERSION;
sendMsg({ type: 'SET_SERVER', server: location.origin });

window.addEventListener('message', async (e) => {
  if (e.source !== window || !e.data || typeof e.data !== 'object') return;
  if (e.data.type === 'SEBELAHAN_EXT_PING') {
    window.postMessage({ type: 'SEBELAHAN_EXT_PONG', version: VERSION }, location.origin);
    return;
  }
  if (e.data.type === 'SEBELAHAN_EXT_JOIN' && e.data.room && e.data.url) {
    const r = await sendMsg({ type: 'START_JOIN', room: e.data.room, url: e.data.url, service: e.data.service, title: e.data.title || '', server: location.origin });
    window.postMessage({ type: 'SEBELAHAN_EXT_JOINED', reqId: e.data.reqId, ok: !!r.ok }, location.origin);
  }
});
