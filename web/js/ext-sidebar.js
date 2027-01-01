// Sidebar live yang dihosting langsung di sebelahan.com supaya seluruh pembaruan UI, suara, kamera, dan sinkronisasi otomatis aktif tanpa install ulang ekstensi.
import { Panel } from '/shared/panel/panel.js';
import { serviceById } from '/shared/services.js';

const params = new URLSearchParams(location.search);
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

// Beri tahu halaman induk setiap kali pengguna mengetik/mengklik sidebar agar tidak pernah memicu jeda/putar/geser otomatis.
let lastSidebarAt = 0, lastPingAt = 0;
const noteSidebar = () => {
  const now = Date.now();
  lastSidebarAt = now;
  if (now - lastPingAt > 150) { lastPingAt = now; postHost({ action: 'sidebarInteract' }); }
};
for (const ev of ['pointerdown', 'mousedown', 'keydown', 'input', 'focusin']) {
  document.addEventListener(ev, noteSidebar, true);
}

const pendingTickets = new Map();
let reqSeq = 0;

function requestTicketFromHost() {
  return new Promise((resolve) => {
    const reqId = ++reqSeq;
    const timer = setTimeout(() => { pendingTickets.delete(reqId); resolve(null); }, 6000);
    pendingTickets.set(reqId, (ticket) => { clearTimeout(timer); resolve(ticket || null); });
    postHost({ action: 'reqTicket', reqId });
  });
}

async function getTicket() {
  // Utamakan tiket dari ekstensi (bebas Safari ITP), cadangan same-origin cookie bila langsung tersedia.
  const t = await requestTicketFromHost();
  if (t) return t;
  try {
    const r = await fetch('/api/ext/ticket', { method: 'POST', credentials: 'same-origin', headers: { 'x-sebelahan-ext': '1' } });
    if (r.ok) { const d = await r.json(); return d.ticket || null; }
  } catch { /* abaikan */ }
  return null;
}

let panel = null;
let lastRemotePlayAt = 0;
let lastRemotePlayback = null;

function mountPanel(id) {
  roomId = id;
  if (panel) panel.finish('restart');
  panel = new Panel({
    root,
    server: location.origin,
    getTicket,
    requireFilm: true,
    openLogin: () => postHost({ action: 'openLogin' }),
    openPermission: (kind) => postHost({ action: 'openPermission', kind }),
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
      if (reason === 'leave') postHost({ action: 'clearState' });
    })
    .on('retry', () => mountPanel(roomId));

  panel.start({ t: 'join', room: roomId });
}

function showAuthNeeded() {
  panel = new Panel({
    root,
    server: location.origin,
    getTicket,
    requireFilm: true,
    openLogin: () => postHost({ action: 'openLogin' }),
    openPermission: (kind) => postHost({ action: 'openPermission', kind }),
    tutup: () => postHost({ action: 'hide' }),
  });
  panel.showCover(
    'Masuk ke Sebelahan',
    'Masuk ke akun Sebelahan sekali saja. Setelah masuk, party langsung berjalan otomatis.',
    'Masuk ke Sebelahan',
    () => postHost({ action: 'openLogin' }),
  );
}

window.addEventListener('message', (e) => {
  if (e.source !== window.parent || !e.data || e.data.sbl !== 'host') return;
  const m = e.data;
  if (m.action === 'resTicket' && pendingTickets.has(m.reqId)) {
    const fn = pendingTickets.get(m.reqId);
    pendingTickets.delete(m.reqId);
    fn(m.ticket || null);
    return;
  }
  if (m.action === 'send' && panel) {
    // Jangan kirim status buffering/iklan ke server agar tidak pernah menjeda/memutar film semua orang secara otomatis.
    if (m.msg?.t === 'buffering' || m.msg?.t === 'ad') return;
    // Pengaman ekstra (termasuk untuk ekstensi v1.1.0 yang belum update):
    // hanya aksi pengguna nyata yang boleh mengubah play/pause/seek, bukan sidebar fokus atau gema pasca-sinkronisasi.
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
    mountPanel(m.room);
  }
});

if (needsAuth || !roomId) showAuthNeeded();
else mountPanel(roomId);
postHost({ action: 'ready' });
