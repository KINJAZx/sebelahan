// Sidebar Cadangan Ekstensi Sebelahan (Chrome, Edge, Brave, & Safari):
// Menjalankan Panel asli (chat, teman, salin link, kamera, mic, izin media) dengan paritas penuh terhadap sidebar live.
import { DEFAULT_SERVER, sendMsg } from '../lib/api.js';
import { Panel } from '../../shared/panel/panel.js';
import { serviceById } from '../../shared/services.js';

const params = new URLSearchParams(location.search);
let server = params.get('server') || DEFAULT_SERVER;
let roomId = params.get('room') || '';
const serviceId = params.get('service') || '';
const needsAuth = params.get('auth') === '1';

const provEl = document.getElementById('sbl-provider');
const hideBtn = document.getElementById('sbl-hide');
const playbar = document.getElementById('sbl-playbar');
const playhint = document.getElementById('sbl-playhint');
const unblockBtn = document.getElementById('sbl-unblock');
const root = document.getElementById('panel');

if (serviceId) provEl.textContent = serviceById(serviceId)?.name || serviceId;

const postHost = (data) => window.parent.postMessage({ sbl: 'sidebar', ...data }, '*');
hideBtn.addEventListener('click', () => postHost({ action: 'hide' }));
unblockBtn.addEventListener('click', () => postHost({ action: 'unblock' }));

let lastSidebarAt = 0, lastPingAt = 0;
const noteSidebar = () => {
  const now = Date.now();
  lastSidebarAt = now;
  if (now - lastPingAt > 150) { lastPingAt = now; postHost({ action: 'sidebarInteract' }); }
};
for (const ev of ['pointerdown', 'mousedown', 'keydown', 'input', 'focusin']) {
  document.addEventListener(ev, noteSidebar, true);
}

let panel = null;
let lastRemotePlayAt = 0;
let lastRemotePlayback = null;

async function getTicket() {
  const r = await sendMsg({ type: 'GET_TICKET', server });
  if (r.server) server = r.server;
  return r.ok ? r.ticket : null;
}

function mountPanel(id) {
  roomId = id;
  if (panel) panel.finish('restart');
  panel = new Panel({
    root,
    server,
    getTicket,
    requireFilm: true,
    openLogin: () => sendMsg({ type: 'OPEN_LOGIN', server }),
    openPermission: (kind) => sendMsg({ type: 'OPEN_URL', url: `${server}/account?izin=${encodeURIComponent(kind || 'cam')}` }),
    tutup: () => postHost({ action: 'hide' }),
  });
  panel
    .on('joined', (d) => {
      if (d.video?.service) provEl.textContent = serviceById(d.video.service)?.name || d.video.service;
      lastRemotePlayAt = Date.now();
      lastRemotePlayback = d.playback || null;
      postHost({ action: 'joined', ...d, isHost: panel.isHost, mayControl: panel.mayControl, serverOffset: panel.conn.clock.offset });
    })
    .on('clock', (offset) => postHost({ action: 'clock', offset }))
    .on('playback', (d) => {
      if (!d.mine) { lastRemotePlayAt = Date.now(); lastRemotePlayback = d.playback || null; }
      postHost({ action: 'playback', ...d });
    })
    .on('video', (d) => {
      lastRemotePlayAt = Date.now();
      lastRemotePlayback = d.playback || null;
      postHost({ action: 'video', ...d });
    })
    .on('lock', () => postHost({ action: 'perm', isHost: panel.isHost, mayControl: panel.mayControl }))
    .on('host', () => postHost({ action: 'perm', isHost: panel.isHost, mayControl: panel.mayControl }))
    .on('chat', () => postHost({ action: 'chat' }))
    .on('ended', (reason) => {
      postHost({ action: 'ended', reason });
      if (reason === 'leave') sendMsg({ type: 'SET_TAB_STATE', state: null });
    })
    .on('retry', () => mountPanel(roomId));

  panel.start({ t: 'join', room: roomId });
}

function showAuthNeeded() {
  panel = new Panel({
    root,
    server,
    getTicket,
    requireFilm: true,
    openLogin: () => sendMsg({ type: 'OPEN_LOGIN', server }),
    openPermission: (kind) => sendMsg({ type: 'OPEN_URL', url: `${server}/account?izin=${encodeURIComponent(kind || 'cam')}` }),
    tutup: () => postHost({ action: 'hide' }),
  });
  panel.showCover(
    'Masuk ke Sebelahan',
    'Masuk ke akun Sebelahan sekali saja. Setelah masuk, party langsung berjalan otomatis.',
    'Masuk ke Sebelahan',
    () => sendMsg({ type: 'OPEN_LOGIN', server }),
  );
}

window.addEventListener('message', (e) => {
  if (e.source !== window.parent || !e.data || e.data.sbl !== 'host') return;
  const m = e.data;
  if (m.action === 'send' && panel) {
    if (m.msg?.t === 'buffering' || m.msg?.t === 'ad') return;
    if (m.msg?.t === 'play' && !m.userGesture) {
      const now = Date.now();
      if (document.hasFocus() || now - lastSidebarAt < 2500) return;
      if (now - lastRemotePlayAt < 3500) return;
      if (lastRemotePlayback && m.msg.playing === lastRemotePlayback.playing) {
        const expected = lastRemotePlayback.position + (lastRemotePlayback.playing ? Math.max(0, (panel.conn?.serverNow?.() || now) - lastRemotePlayback.at) / 1000 : 0);
        if (Math.abs((m.msg.position || 0) - expected) < 4) return;
      }
    }
    panel.send(m.msg);
  }
  else if (m.action === 'tell' && panel) panel.tell(m.text);
  else if (m.action === 'blocked') {
    playbar.hidden = !m.on;
    unblockBtn.hidden = !m.on;
    playhint.textContent = m.on ? 'Browser menahan putar otomatis' : 'Sinkron otomatis aktif';
  } else if (m.action === 'start' && m.room) {
    if (m.server) server = m.server;
    mountPanel(m.room);
  }
});

if (needsAuth || !roomId) showAuthNeeded();
else mountPanel(roomId);
postHost({ action: 'ready' });
