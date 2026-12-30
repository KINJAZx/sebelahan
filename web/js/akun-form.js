import { el, nextPage, post } from './api.js';
import { pilih } from './belah.js';
import { SEATS, seat } from '/shared/panel/icons.js';

for (const a of document.querySelectorAll('a[data-bawa]')) if (location.search) a.href += location.search;

// Siluet dipilih saat mendaftar dan langsung duduk di jendela sebelah.
const siluet = document.getElementById('siluet');
if (siluet) {
  siluet.append(...SEATS.map(([name], i) => el('label', {}, el('input', { type: 'radio', name: 'seat', value: String(i), checked: i === 0 }), seat(i), el('span', { textContent: name }))));
  siluet.addEventListener('change', (e) => pilih(Number(e.target.value)));
}

export function showRecovery(form, code, next) {
  const salin = el('button', { type: 'button', className: 'tombol garis', textContent: 'Salin kode', onclick: async () => { try { await navigator.clipboard.writeText(code); salin.textContent = 'Tersalin'; } catch { getSelection().selectAllChildren(box.querySelector('output')); } } });
  const box = el('section', { className: 'formulir kode' }, el('h1', { textContent: 'Simpan kode pemulihanmu', tabIndex: -1 }),
    el('p', { textContent: 'Kalau lupa kata sandi, kode ini satu-satunya cara membuat yang baru. Kode ini hanya ditampilkan sekali.' }), el('output', { textContent: code, asli: true }),
    el('p', { className: 'aksi' }, salin,
      el('a', { className: 'tombol', href: next, textContent: 'Sudah kusimpan, lanjut' })));
  const old = form.closest('.formulir, .atur'); old.replaceWith(box); box.querySelector('h1').focus();
}

export function wire(form, onDone) {
  const general = form.querySelector('.umum'), button = form.querySelector('[type=submit]');
  const mark = (name, text) => {
    const input = form.elements[name], out = form.querySelector(`#${name}-g`);
    if (!input || !out) return false;
    out.textContent = text; input.setAttribute('aria-invalid', String(!!text)); return true;
  };
  form.addEventListener('input', (e) => { mark(e.target.name, ''); general.textContent = ''; });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (button.disabled) return;
    general.textContent = '';
    const body = Object.fromEntries(new FormData(form));
    if ('seat' in body) body.seat = Number(body.seat);
    const empty = [...form.elements].find((i) => i.required && !i.value.trim());
    if (empty) { const t = empty.dataset.kosong; if (!mark(empty.name, t)) general.textContent = t; empty.focus(); return; }
    button.disabled = true;
    const r = await post(form.dataset.api, body);
    button.disabled = false;
    if (!r.ok) { if (r.field && mark(r.field, r.error)) form.elements[r.field].focus(); else general.textContent = r.error; return; }
    onDone(r);
  });
}
if (!document.getElementById('duduk')) for (const form of document.querySelectorAll('form[data-api]')) wire(form, (r) => { if (r.recovery) showRecovery(form, r.recovery, nextPage()); else location.assign(nextPage()); });
