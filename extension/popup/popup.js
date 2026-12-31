import { sendMsg } from '../lib/api.js';
import { logo } from '../../shared/logo/logo.js';
import { SERVICES } from '../../shared/services.js';

const akunBtn = document.getElementById('akun');
const aksi = document.getElementById('aksi');
const friendsBtn = document.getElementById('friends');
const webBtn = document.getElementById('web');
const grid = document.getElementById('grid');

let server = 'https://sebelahan.com';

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

sendMsg({ type: 'GET_ME' }).then((r) => {
  if (r.server) server = r.server;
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
});
