import { DEFAULT_SERVER, sendMsg } from '../lib/api.js';
import { logo } from '../../shared/logo/logo.js';
import { SERVICES } from '../../shared/services.js';

const liveFrame = document.getElementById('live-frame');
const fallback = document.getElementById('fallback');
const akunBtn = document.getElementById('akun');
const aksi = document.getElementById('aksi');
const friendsBtn = document.getElementById('friends');
const webBtn = document.getElementById('web');
const grid = document.getElementById('grid');

let server = DEFAULT_SERVER;
let meRes = null;
let liveReady = false;

// Bangun cadangan lokal instan sambil memuat popup live auto-update dari sebelahan.com/ext-popup.
for (const s of SERVICES) {
  const li = document.createElement('li');
  const b = document.createElement('button');
  b.type = 'button';
  b.title = `Nonton di ${s.name}`;
  b.setAttribute('aria-label', `Nonton di ${s.name}`);
  b.append(logo(s.id, { luas: 2200, akar: '../logos/', nama: s.name }));
  b.onclick = () => { sendMsg({ type: 'OPEN_URL', url: s.home }); window.close(); };
  li.append(b);
  grid.append(li);
}

function paintFallback(r) {
  if (r.user) {
    const dot = document.createElement('span');
    dot.className = 'dot';
    akunBtn.replaceChildren(dot, document.createTextNode(r.user.name));
    akunBtn.title = `Masuk sebagai ${r.user.name}`;
    akunBtn.classList.remove('masuk');
    akunBtn.onclick = () => { sendMsg({ type: 'OPEN_URL', url: `${server}/account` }); window.close(); };
    aksi.hidden = false;
    friendsBtn.onclick = () => { sendMsg({ type: 'OPEN_URL', url: `${server}/friends` }); window.close(); };
    webBtn.onclick = () => { sendMsg({ type: 'OPEN_URL', url: `${server}/start` }); window.close(); };
  } else {
    akunBtn.textContent = 'Masuk';
    akunBtn.title = 'Masuk ke akun Sebelahan';
    akunBtn.classList.add('masuk');
    akunBtn.onclick = () => { sendMsg({ type: 'OPEN_URL', url: `${server}/sign-in?next=%2Fstart` }); window.close(); };
  }
}

function pushMeToFrame() {
  if (!liveReady || !meRes || !liveFrame.contentWindow) return;
  liveFrame.contentWindow.postMessage({ sblPopup: 'ext', action: 'me', user: meRes.user || null, server }, new URL(server).origin);
}

window.addEventListener('message', (e) => {
  if (e.source !== liveFrame.contentWindow || e.origin !== new URL(server).origin || !e.data || e.data.sblPopup !== 'frame') return;
  if (e.data.action === 'ready') {
    liveReady = true;
    liveFrame.hidden = false;
    fallback.hidden = true;
    pushMeToFrame();
  } else if (e.data.action === 'openUrl' && typeof e.data.url === 'string') {
    sendMsg({ type: 'OPEN_URL', url: e.data.url });
    window.close();
  }
});

sendMsg({ type: 'GET_ME' }).then((r) => {
  meRes = r;
  if (r.server) server = r.server;
  paintFallback(r);
  liveFrame.src = `${server}/ext-popup`;
  pushMeToFrame();
});
