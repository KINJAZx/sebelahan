import { sendMsg } from '../lib/api.js';
import { SERVICES } from '../../shared/services.js';

const userEl = document.getElementById('user');
const loginBtn = document.getElementById('login');
const friendsBtn = document.getElementById('friends');
const grid = document.getElementById('grid');

let server = 'https://sebelahan.com';

for (const s of SERVICES) {
  const li = document.createElement('li');
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = s.name;
  b.onclick = () => { sendMsg({ type: 'OPEN_URL', url: s.home }); window.close(); };
  li.append(b);
  grid.append(li);
}

sendMsg({ type: 'GET_ME' }).then((r) => {
  if (r.server) server = r.server;
  if (r.user) {
    userEl.textContent = `Masuk sebagai ${r.user.name}`;
    friendsBtn.hidden = false;
    friendsBtn.onclick = () => { sendMsg({ type: 'OPEN_URL', url: `${server}/friends` }); window.close(); };
  } else {
    userEl.textContent = 'Belum masuk ke akun Sebelahan.';
    loginBtn.hidden = false;
    loginBtn.onclick = () => { sendMsg({ type: 'OPEN_URL', url: `${server}/sign-in?next=%2Fstart` }); window.close(); };
  }
});
