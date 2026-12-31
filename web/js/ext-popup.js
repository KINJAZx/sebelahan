// Popup live dari sebelahan.com supaya logo layanan & tata letaknya otomatis ikut terbarui tanpa install ulang ekstensi.
import { logo } from '/shared/logo/logo.js';
import { SERVICES } from '/shared/services.js';

const akunBtn = document.getElementById('akun');
const aksi = document.getElementById('aksi');
const friendsBtn = document.getElementById('friends');
const webBtn = document.getElementById('web');
const grid = document.getElementById('grid');

const postParent = (data) => window.parent.postMessage({ sblPopup: 'frame', ...data }, '*');
const openUrl = (url) => postParent({ action: 'openUrl', url });

for (const s of SERVICES) {
  const li = document.createElement('li');
  const b = document.createElement('button');
  b.type = 'button';
  b.title = `Nonton di ${s.name}`;
  b.setAttribute('aria-label', `Nonton di ${s.name}`);
  b.append(logo(s.id, { luas: 2200, akar: '/shared/logo/', nama: s.name }));
  b.onclick = () => openUrl(s.home);
  li.append(b);
  grid.append(li);
}

function paintUser(user, server = location.origin) {
  if (user) {
    const dot = document.createElement('span');
    dot.className = 'dot';
    akunBtn.replaceChildren(dot, document.createTextNode(user.name));
    akunBtn.title = `Masuk sebagai ${user.name}`;
    akunBtn.classList.remove('masuk');
    akunBtn.onclick = () => openUrl(`${server}/account`);
    aksi.hidden = false;
    friendsBtn.onclick = () => openUrl(`${server}/friends`);
    webBtn.onclick = () => openUrl(`${server}/start`);
  } else {
    akunBtn.textContent = 'Masuk';
    akunBtn.title = 'Masuk ke akun Sebelahan';
    akunBtn.classList.add('masuk');
    akunBtn.onclick = () => openUrl(`${server}/sign-in?next=%2Fstart`);
    aksi.hidden = true;
  }
}

window.addEventListener('message', (e) => {
  if (e.source !== window.parent || !e.data || e.data.sblPopup !== 'ext') return;
  if (e.data.action === 'me') paintUser(e.data.user, e.data.server || location.origin);
});

postParent({ action: 'ready' });
