// Panel party. Bisa dipindah ke jendela melayang, jadi dokumennya selalu diambil dari `root`.
import { MEREK } from '../merek.js';
import { Connection } from './connection.js';
import { Mesh, mediaProblem } from './rtc.js';
import { icon, seat } from './icons.js';
import { CEPAT, REAKSI, reaksi, urai } from '../reaksi.js';
import { serviceById } from '../services.js';

const el = (tag, props = {}, ...kids) => {
  const { data, asli, ...rest } = props;
  const e = Object.assign(document.createElement(tag), rest);
  if (data) Object.assign(e.dataset, data); if (asli) e.translate = false; // nama, obrolan, dan judul tidak ikut diterjemahkan
  e.append(...kids.filter((k) => k != null)); return e;
};

export class Panel extends EventTarget {
  /**
   * @param root elemen kosong  @param server alamat server Sebelahan
   * @param openLogin  dipanggil saat akun belum masuk
   * @param tutup  bila diisi, panel punya tombol untuk menutupnya
   * @param teman  false di panel contoh: tanpa menu orang dan undangan teman
   */
  constructor({ root, server, openLogin, openPermission = null, teman = true, tutup = null, getTicket = null, requireFilm = false }) {
    super();
    Object.assign(this, { root, server, openLogin, openPermission, teman, tutup, getTicket, requireFilm }); this.hub = new Map(); this.friends = null;
    this.members = new Map(); this.tiles = new Map(); this.me = null; this.room = null; this.locked = false; this.typers = new Map(); this.unread = 0; this.hasFilm = !requireFilm;
    this.build();
  }
  emit(type, detail) { this.dispatchEvent(new CustomEvent(type, { detail })); }
  on(type, fn) { this.addEventListener(type, (e) => fn(e.detail)); return this; }
  get isHost() { return !!this.members.get(this.me)?.host; }
  get mayControl() { return !this.locked || this.isHost; }
  get invite() { return new URL(`/join/${this.room}`, this.server).href; }
  send(msg) { this.conn?.send(msg); }

  build() {
    this.title = el('p', { className: 'nb-title', asli: true }); this.state = el('p', { className: 'nb-state', textContent: 'Menyambungkan' });
    this.copyBtn = el('button', { type: 'button', className: 'nb-copy', onclick: () => this.copyInvite() }, icon('link')); this.copyBtn.title = 'Salin link undangan'; this.copyBtn.setAttribute('aria-label', 'Salin link undangan');
    this.inviteBtn = el('button', { type: 'button', className: 'nb-ajak', title: 'Undang teman', hidden: !this.teman, onclick: () => this.openFriends() }, icon('ajak')); this.inviteBtn.setAttribute('aria-label', 'Undang teman');
    this.tutupBtn = el('button', { type: 'button', className: 'nb-tutup', title: 'Tutup panel', hidden: !this.tutup, onclick: () => this.tutup() }, icon('close')); this.tutupBtn.setAttribute('aria-label', 'Tutup panel');
    this.seats = el('ul', { className: 'nb-seats' }); this.seats.setAttribute('aria-label', 'Orang di party ini');
    this.log = el('div', { className: 'nb-log', tabIndex: 0 }); this.log.setAttribute('role', 'log'); this.log.setAttribute('aria-label', 'Chat');
    this.typing = el('p', { className: 'nb-typing' });
    this.input = el('input', { type: 'text', maxLength: 500, placeholder: 'Tulis pesan', autocomplete: 'off', oninput: () => this.noteTyping() }); this.input.setAttribute('aria-label', 'Tulis pesan');
    const sendBtn = el('button', { type: 'submit', className: 'nb-send', title: 'Kirim pesan' }, icon('send')); sendBtn.setAttribute('aria-label', 'Kirim pesan');
    this.emoBtn = el('button', { type: 'button', className: 'nb-emobtn', title: 'Emotikon', onclick: () => this.toggleEmo() }, icon('senyum')); this.emoBtn.setAttribute('aria-label', 'Emotikon'); this.emoBtn.setAttribute('aria-expanded', 'false');
    const form = el('form', { className: 'nb-form', onsubmit: (e) => { e.preventDefault(); this.say(); } }, this.input, this.emoBtn, sendBtn);
    const gambar = (kode, onclick) => { const b = el('button', { type: 'button', title: REAKSI[kode], onclick }, reaksi(kode)); b.setAttribute('aria-label', REAKSI[kode]); return b; };
    const reacts = this.reacts = el('div', { className: 'nb-reacts' }, ...CEPAT.map((kode) => gambar(kode, () => this.send({ t: 'react', kode }))));
    this.emo = el('div', { className: 'nb-emos', hidden: true }, ...Object.keys(REAKSI).map((kode) => gambar(kode, (e) => this.insertEmo(kode, e)))); this.emo.setAttribute('role', 'group'); this.emo.setAttribute('aria-label', 'Tambahkan emotikon ke pesan');
    const tool = (label, onclick) => el('button', { type: 'button', className: 'nb-tool', onclick }, el('span', { textContent: label }));
    this.micBtn = tool('Mic', () => this.media('mic')); this.camBtn = tool('Kamera', () => this.media('cam'));
    this.lockBtn = tool('Kunci', () => this.send({ t: 'lock', on: !this.locked })); this.leaveBtn = tool('Keluar', () => this.leave()); this.leaveBtn.prepend(icon('leave'));
    this.note = el('p', { className: 'nb-note', hidden: true }); this.note.setAttribute('role', 'status');
    this.sound = el('button', { type: 'button', className: 'nb-sound', hidden: true, textContent: 'Nyalakan suara teman', onclick: () => this.playAll() });
    this.cover = el('div', { className: 'nb-cover', hidden: true });
    this.sheet = el('div', { className: 'nb-tirai', hidden: true, onclick: (e) => { if (e.target === this.sheet) this.closeSheet(); } });
    this.root.classList.add('nb');
    this.root.replaceChildren(
      el('header', { className: 'nb-top' }, el('div', {}, this.title, this.state), el('div', { className: 'nb-aksi' }, this.copyBtn, this.inviteBtn, this.tutupBtn)),
      this.seats, this.sound, this.log, this.typing, reacts, this.emo, form,
      el('div', { className: 'nb-tools' }, this.micBtn, this.camBtn, this.lockBtn, this.leaveBtn), this.sheet, this.note, this.cover,
    );
    this.root.addEventListener('keydown', (e) => { if (e.key !== 'Escape') return; if (!this.sheet.hidden) this.closeSheet(); else if (!this.emo.hidden) { this.toggleEmo(false); this.emoBtn.focus(); } });
    // Pintasan huruf di halaman induk tidak boleh ikut jalan saat mengetik.
    for (const t of ['keydown', 'keyup', 'keypress']) this.root.addEventListener(t, (e) => e.stopPropagation());
    // Setiap klik/ketik di panel otomatis membuka izin putar suara & video teman bila browser sebelumnya menahannya.
    const unlockMedia = () => {
      const needUnlock = !this.sound.hidden || [...this.tiles.entries()].some(([id, t]) =>
        id !== this.me && ((t.audio.srcObject?.getAudioTracks().length && (t.audio.paused || t.audio.muted))
          || (t.video.srcObject?.getVideoTracks().length && t.video.paused)));
      if (needUnlock) this.playAll();
    };
    this.root.addEventListener('pointerdown', unlockMedia);
    this.root.addEventListener('keydown', unlockMedia);
    // Saat kembali ke tab/jendela di Chrome, Edge, Firefox, Safari, atau HP, lanjutkan video & suara teman yang sempat dijeda latar belakang.
    this.onWake = () => {
      if (this.ended || document.hidden) return;
      for (const [id, t] of this.tiles) {
        if (id === this.me) { if (t.video.srcObject && t.video.paused) t.video.play().catch(() => {}); continue; }
        if (t.video.srcObject && t.video.paused) t.video.play().catch(() => {});
        if (t.audio.srcObject && t.audio.paused) this.playAudio(t.audio);
      }
    };
    document.addEventListener('visibilitychange', this.onWake);
    window.addEventListener('focus', this.onWake);
    this.paintTools();
  }

  async start(entry) {
    let iceServers = [];
    try {
      const opts = this.getTicket ? { credentials: 'same-origin', headers: { 'x-sebelahan-ext': '1' } } : { credentials: 'same-origin' };
      iceServers = (await (await fetch(new URL('/api/config', this.server), opts)).json()).iceServers;
    } catch { /* soket akan mencoba lagi dan menerima konfigurasi TURN lewat koneksi terautentikasi */ }
    if (this.ended) return;
    this.conn = new Connection(this.server, { getTicket: this.getTicket });
    this.mesh = new Mesh({ send: (m) => this.send(m), iceServers });
    this.mesh.addEventListener('local', () => { this.send({ t: 'media', cam: this.mesh.cam, mic: this.mesh.mic }); this.paintTools(); this.paintTile(this.me); });
    this.mesh.addEventListener('stream', ({ detail }) => this.attachStream(detail.id, detail.stream));
    this.mesh.addEventListener('peer', ({ detail }) => {
      if (detail.state === 'connected') {
        const rs = this.mesh?.streamOf?.(detail.id);
        if (rs) this.attachStream(detail.id, rs);
        const t = this.tiles.get(detail.id);
        if (t?.video.srcObject && t.video.paused) t.video.play().catch(() => {});
        if (t?.audio.srcObject && t.audio.paused) this.playAudio(t.audio);
      } else if (detail.state === 'failed') {
        this.tell('Sambungan suara/kamera terhambat jaringan antarperangkat. Mencoba menyambung ulang…', 6000);
      }
    });
    this.conn.on('status', (s) => this.paintState(s)).on('message', (m) => this.receive(m)).on('clock', (o) => this.emit('clock', o));
    this.conn.start(entry);
  }

  receive(m) {
    switch (m.t) {
      case 'joined': {
        const again = !!this.room;
        this.me = m.you; this.room = m.room; this.locked = m.locked;
        this.members = new Map(m.members.map((x) => [x.id, x]));
        for (const id of this.tiles.keys()) if (!this.members.has(id)) this.dropTile(id);
        this.log.replaceChildren(); this.lastFrom = null; for (const c of m.chat) this.addChat(c, true);
        this.setVideo(m.video);
        if (this.mesh.cam || this.mesh.mic) this.send({ t: 'media', cam: this.mesh.cam, mic: this.mesh.mic });
        this.mesh.reset(m.you, m.members);
        for (const x of m.members) this.paintTile(x.id);
        this.paintTools(); this.hideCover();
        this.emit('joined', { room: m.room, video: m.video, playback: m.playback, again });
        break;
      }
      case 'member': {
        const was = this.members.get(m.member.id);
        this.members.set(m.member.id, m.member);
        // Status sendiri untuk kamera dan mikrofon mengikuti perangkat, bukan gema server.
        this.mesh.setMember(m.member);
        this.paintTile(m.member.id);
        if (was?.host !== m.member.host) { this.paintTools(); this.emit('host', this.isHost); }
        break;
      }
      case 'left': this.members.delete(m.id); this.mesh.setMember({ id: m.id, online: false }); this.dropTile(m.id); this.setTyping(m.id, false); break;
      case 'play':
        if (m.denied) this.tell('Kontrol putar dikunci oleh host.');
        this.emit('playback', { playback: m.playback, mine: m.by === this.me && !m.denied, force: !!m.denied, oleh: this.members.get(m.by)?.name || '' }); break;
      case 'video': this.setVideo(m.video); this.emit('video', { video: m.video, playback: m.playback, by: m.by, denied: m.denied }); if (m.denied) this.tell('Kontrol putar dikunci oleh host.'); break;
      case 'title': this.title.textContent = m.title; this.emit('title', m.title); break;
      case 'chat': this.addChat(m.entry); if (!m.entry.system) { this.setTyping(m.entry.from, false); if (m.entry.from !== this.me) this.emit('chat', m.entry); } break;
      case 'react': this.showReaction(m.from, m.kode); break;
      case 'typing': this.setTyping(m.from, m.on); break;
      case 'config': this.mesh?.setIceServers(m.iceServers); break;
      case 'signal': this.mesh.signal(m.from, m.data); break;
      case 'lock': this.locked = m.on; this.paintTools(); this.emit('lock', m.on); break;
      case 'hubungan': this.setRelations(m); break;
      case 'teman': this.friends = m.list; this.paintFriends(); break;
      case 'diundang': this.invited.add(m.id); this.paintFriends(); break;
      case 'kabar': if (m.jenis === 'status') { const f = this.friends?.find((x) => x.id === m.id); if (f) { f.status = m.status; this.paintFriends(); } } else if (m.jenis === 'teman' && this.sheetKind === 'teman') this.send({ t: 'daftar-teman' }); break;
      case 'error': this.failed(m); break;
    }
  }

  failed(m) {
    if (m.code === 'media') { this.mesh.toggle('cam', false); this.mesh.toggle('mic', false); }
    if (m.fatal || m.code === 'replaced') {
      this.finish(m.code);
      if (m.code === 'auth') this.showCover(`Masuk ke ${MEREK}`, `Kamu perlu akun ${MEREK} untuk ikut party.`, 'Masuk', this.openLogin);
      else if (m.code === 'replaced') this.showCover('Kamu sedang menonton di tab lain', 'Satu akun hanya dapat satu kursi per party.', 'Pindah ke sini', () => this.emit('retry'));
      else this.showCover({ gone: 'Party ini sudah berakhir', tolak: 'Kamu tidak bisa ikut party ini' }[m.code] || 'Kamu belum bisa ikut', m.message, 'Mulai party lain', () => location.assign('/start'));
      return;
    }
    this.tell(m.message);
  }
  finish(reason) {
    if (this.ended) return;
    this.ended = true; this.endReason = reason; this.closeSheet(false); this.stopMeters();
    clearTimeout(this.pindahTimer);
    if (this.onWake) { document.removeEventListener('visibilitychange', this.onWake); window.removeEventListener('focus', this.onWake); }
    this.mesh?.close(); this.conn?.stop(reason); this.emit('ended', reason);
  }
  leave() { this.finish('leave'); this.showCover('Kamu keluar dari party', 'Partynya masih berjalan selama ada yang menonton.', 'Kembali ke party', () => this.emit('retry')); }

  // --- Tampilan ---
  setVideo(v) {
    this.video = v;
    this.hasFilm = !this.requireFilm || Boolean(v?.videoId);
    this.title.textContent = v.title || `${v.videoId ? 'Video' : 'Party'} ${serviceById(v.service)?.name || ''}`.trim();
    this.copyBtn.classList.toggle('is-wait', !this.hasFilm);
    this.inviteBtn.classList.toggle('is-wait', !this.hasFilm);
  }
  paintState(s) {
    this.status = s; this.root.dataset.status = s;
    this.state.textContent = { connecting: 'Menyambungkan', retry: 'Koneksi putus. Menyambung ulang', online: 'Tersambung', ended: 'Berakhir' }[s] || '';
    this.emit('status', s);
  }
  paintTools() {
    const set = (b, on, onIcon, offIcon, label) => { b.querySelector('svg')?.remove(); b.prepend(icon(on ? onIcon : offIcon)); b.setAttribute('aria-pressed', String(on)); b.setAttribute('aria-label', label); b.title = label; };
    const { mic = false, cam = false } = this.mesh || {};
    set(this.micBtn, mic, 'mic', 'micOff', mic ? 'Matikan mikrofon' : 'Nyalakan mikrofon');
    set(this.camBtn, cam, 'cam', 'camOff', cam ? 'Matikan kamera' : 'Nyalakan kamera');
    set(this.lockBtn, this.locked, 'lock', 'unlock', this.locked ? 'Buka kontrol putar untuk semua orang' : 'Kunci kontrol putar');
    this.lockBtn.hidden = !this.isHost;
  }
  paintTile(id) {
    const m = this.members.get(id);
    if (!m) return;
    let t = this.tiles.get(id);
    if (!t) {
      // JANGAN pakai attribute `hidden` (display:none) pada <video> karena Safari WebKit menghentikan decoding WebRTC pada video tersembunyi.
      const video = el('video', { autoplay: true, playsInline: true, muted: true });
      video.setAttribute('autoplay', ''); video.setAttribute('playsinline', ''); video.setAttribute('muted', '');
      const onFrame = () => this.paintTile(id);
      for (const ev of ['loadedmetadata', 'loadeddata', 'canplay', 'playing', 'resize']) video.addEventListener(ev, onFrame);
      // Audio terpisah dari <video> supaya Safari WebKit tetap memutar suara teman baik saat kamera menyala maupun mati.
      const audio = el('audio', { autoplay: true, playsInline: true });
      audio.setAttribute('autoplay', ''); audio.setAttribute('playsinline', '');
      audio.addEventListener('playing', () => this.checkSoundBanner());
      audio.addEventListener('pause', () => this.checkSoundBanner());
      const art = el('div', { className: 'nb-art' }), name = el('span', { className: 'nb-name', asli: true }), flag = el('span', { className: 'nb-flag' });
      const camBadge = el('span', { className: 'nb-badge nb-cam' }), micBadge = el('span', { className: 'nb-badge nb-mic' });
      const badges = el('div', { className: 'nb-badges' }, camBadge, micBadge);
      const meta = el('div', { className: 'nb-meta' }, name, flag);
      const foot = el('div', { className: 'nb-foot' }, meta, badges);
      const menu = el('button', { type: 'button', className: 'nb-orang', hidden: true, onclick: () => this.openPerson(id) });
      const role = el('span', { className: 'nb-role', hidden: true });
      const frame = el('div', { className: 'nb-frame' }, art, video, role, menu);
      const li = el('li', { data: { id } }, frame, foot, audio);
      t = { li, frame, video, audio, art, name, flag, role, cam: camBadge, mic: micBadge, menu }; this.tiles.set(id, t); this.seats.append(li);
    }
    const mine = id === this.me, cam = mine ? !!this.mesh?.cam : !!m.cam, mic = mine ? !!this.mesh?.mic : !!m.mic;
    if (t.seat !== m.seat) { t.art.replaceChildren(seat(m.seat)); t.seat = m.seat; }
    t.name.textContent = m.name || 'Kamu';
    t.name.title = mine ? `${t.name.textContent} (Kamu)` : t.name.textContent;
    t.li.classList.toggle('is-host', !!m.host);
    const label = !m.online ? 'Offline' : m.ad ? 'Iklan' : m.buffering ? 'Memuat' : m.host ? 'Host' : mine ? 'Kamu' : '';
    t.flag.textContent = label;
    t.flag.hidden = !label;
    t.role.textContent = label;
    t.role.hidden = !label;
    t.menu.hidden = mine || !this.teman; t.menu.setAttribute('aria-label', `Pilihan untuk ${m.name}`);
    t.li.classList.toggle('is-off', !m.online);
    t.cam.dataset.on = String(cam);
    t.cam.replaceChildren(icon(cam ? 'cam' : 'camOff'));
    t.cam.title = cam ? 'Kamera menyala' : 'Kamera mati';
    t.mic.dataset.on = String(mic);
    t.mic.replaceChildren(icon(mic ? 'mic' : 'micOff'));
    t.mic.title = mic ? 'Mikrofon menyala' : 'Mikrofon mati';
    if (mine) {
      t.video.muted = true; t.audio.muted = true;
      const vTracks = cam ? this.mesh.local.getVideoTracks() : [];
      const curV = t.video.srcObject?.getVideoTracks()?.[0] || null;
      if (curV !== (vTracks[0] || null)) t.video.srcObject = vTracks.length ? new MediaStream(vTracks) : null;
      if (vTracks.length) t.video.play().catch(() => {});
      t.li.classList.add('is-me');
      this.watchVoice(id, mic ? this.mesh.local : null);
    } else if (!t.video.srcObject && cam) {
      // Bila pesan media tiba setelah ontrack atau video sempat belum terpasang, tarik ulang stream aktif dari mesh.
      const rs = this.mesh?.streamOf?.(id);
      const bestV = rs?.getVideoTracks().filter((tr) => tr.readyState !== 'ended');
      if (bestV?.length) {
        const pickV = bestV.find((tr) => !tr.muted) || bestV.at(-1);
        t.video.srcObject = new MediaStream([pickV]);
        t.video.muted = true;
        t.video.play().catch(() => {});
      }
    }
    const activeV = t.video.srcObject?.getVideoTracks().find((tr) => tr.readyState !== 'ended') || null;
    const hasTrack = Boolean(activeV);
    const hasFrames = hasTrack && (t.video.videoWidth > 0 || t.video.readyState >= 2);
    const showVideo = hasFrames && (cam || (!mine && !activeV.muted));
    t.video.classList.toggle('is-live', showVideo);
    t.li.classList.toggle('has-cam', showVideo);
    if (!mic) t.li.classList.remove('is-speaking');
    this.susun();
  }
  /** Ukuran petak adaptif untuk 1 sampai 5 orang supaya proporsional (tidak kebesaran) dan semua kamera terlihat bersama. */
  susun() {
    const n = this.tiles.size, cams = [...this.tiles.values()].filter((x) => x.video.classList.contains('is-live')).length, s = this.seats;
    s.dataset.count = String(Math.min(5, Math.max(1, n)));
    s.dataset.cams = String(cams);
    s.dataset.susun = n <= 3 ? 'satu' : 'dua';
    s.toggleAttribute('data-lebar', cams > 0);
  }
  dropTile(id) { this.watchVoice(id, null); const t = this.tiles.get(id); if (t) { clearTimeout(t.videoKick); t.video.srcObject = null; t.audio.srcObject = null; t.li.remove(); this.tiles.delete(id); this.susun(); } if (this.sheetKind === id) this.closeSheet(); }
  attachStream(id, stream) {
    const t = this.tiles.get(id);
    if (!t) return;
    const vTracks = stream ? stream.getVideoTracks().filter((tr) => tr.readyState !== 'ended') : [];
    const aTracks = stream ? stream.getAudioTracks().filter((tr) => tr.readyState !== 'ended') : [];
    const bestV = vTracks.find((tr) => !tr.muted) || vTracks.at(-1) || null;
    const bestA = aTracks.find((tr) => !tr.muted) || aTracks.at(-1) || null;
    const curV = t.video.srcObject?.getVideoTracks()?.[0] || null;
    if (curV !== bestV) t.video.srcObject = bestV ? new MediaStream([bestV]) : null;
    if (bestV) {
      t.video.muted = true;
      t.video.play().catch(() => {});
      // Jika dekoder Safari/Chrome belum memunculkan bingkai meski track aktif (termasuk setelah TURN baru tersambung), segarkan srcObject hingga 2x.
      clearTimeout(t.videoKick);
      const kickDecode = (attempt = 0) => {
        if (this.ended || this.tiles.get(id) !== t) return;
        const tr = t.video.srcObject?.getVideoTracks()?.[0];
        if (!tr || tr.readyState !== 'live' || t.video.videoWidth > 0) return;
        if (!tr.muted) {
          t.video.srcObject = new MediaStream([tr]);
          t.video.muted = true;
          t.video.play().catch(() => {});
        }
        if (attempt < 2) t.videoKick = setTimeout(() => kickDecode(attempt + 1), 1600);
      };
      t.videoKick = setTimeout(() => kickDecode(0), 1400);
    } else {
      clearTimeout(t.videoKick);
    }
    const curA = t.audio.srcObject?.getAudioTracks()?.[0] || null;
    if (curA !== bestA) t.audio.srcObject = bestA ? new MediaStream([bestA]) : null;
    if (bestA) this.playAudio(t.audio);
    else this.checkSoundBanner();
    this.watchVoice(id, bestA ? t.audio.srcObject : null);
    this.paintTile(id);
  }
  checkSoundBanner() {
    const perlu = [...this.tiles.entries()].some(([id, t]) =>
      id !== this.me && t.audio.srcObject?.getAudioTracks().some((tr) => tr.readyState !== 'ended') && (t.audio.paused || t.audio.muted));
    this.sound.hidden = !perlu;
  }
  /** Browser bisa menahan suara sebelum halaman pernah diklik. Video selalu tampil (muted), suara lewat <audio> terpisah. */
  playAudio(audio, retry = true) {
    audio.muted = false;
    audio.volume = 1;
    audio.play().then(() => this.checkSoundBanner()).catch((e) => {
      if (e.name === 'NotAllowedError') { this.sound.hidden = false; return; }
      if (retry && !this.ended && audio.srcObject?.getAudioTracks().some((tr) => tr.readyState !== 'ended')) {
        setTimeout(() => { if (!this.ended && audio.srcObject && audio.paused) this.playAudio(audio, false); }, 300);
        return;
      }
      this.checkSoundBanner();
    });
  }
  playAll() {
    this.sound.hidden = true;
    if (this.voiceCtx?.state === 'suspended') this.voiceCtx.resume().catch(() => {});
    for (const [id, t] of this.tiles) {
      if (id === this.me) { if (t.video.srcObject) t.video.play().catch(() => {}); continue; }
      if (t.video.srcObject) t.video.play().catch(() => {});
      if (t.audio.srcObject) this.playAudio(t.audio);
    }
  }
  /** Lampu border hijau menyala saat berbicara: lokal via AudioContext, jarak jauh via WebRTC stats (aman untuk <audio> Safari). */
  watchVoice(id, stream) {
    this.meters ||= new Map();
    const aTrack = stream?.getAudioTracks?.()[0] || null;
    const prev = this.meters.get(id);
    if (prev?.track === aTrack) return;
    if (prev) { prev.stop(); this.meters.delete(id); }
    const tile = this.tiles.get(id);
    tile?.li.classList.remove('is-speaking');
    if (!aTrack) return;

    let holdUntil = 0;
    const setTalk = (loud) => {
      const now = Date.now();
      if (loud) holdUntil = now + 320;
      const m = this.members.get(id);
      const micOn = id === this.me ? !!this.mesh?.mic : !!m?.mic;
      this.tiles.get(id)?.li.classList.toggle('is-speaking', micOn && now < holdUntil);
    };

    if (id !== this.me) {
      // Jarak jauh: JANGAN gunakan AudioContext.createMediaStreamSource pada remote track agar Safari WebKit tidak membisukan <audio>.
      const tick = setInterval(async () => {
        if (this.ended || aTrack.readyState === 'ended') { this.watchVoice(id, null); return; }
        const lvl = await this.mesh?.getRemoteAudioLevel?.(id);
        setTalk((lvl || 0) > 0.012);
      }, 140);
      this.meters.set(id, {
        track: aTrack,
        stop: () => { clearInterval(tick); this.tiles.get(id)?.li.classList.remove('is-speaking'); },
      });
      return;
    }

    const AC = globalThis.AudioContext || this.root.ownerDocument?.defaultView?.AudioContext;
    if (!AC) return;
    try {
      if (!this.voiceCtx || this.voiceCtx.state === 'closed') this.voiceCtx = new AC();
      if (this.voiceCtx.state === 'suspended') this.voiceCtx.resume().catch(() => {});
      const src = this.voiceCtx.createMediaStreamSource(new MediaStream([aTrack]));
      const analyser = this.voiceCtx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);
      const buf = new Uint8Array(analyser.fftSize);
      const tick = setInterval(() => {
        if (this.ended || aTrack.readyState === 'ended') { this.watchVoice(id, null); return; }
        analyser.getByteTimeDomainData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i++) { const d = (buf[i] - 128) / 128; sum += d * d; }
        setTalk(Math.sqrt(sum / buf.length) > 0.018);
      }, 120);
      this.meters.set(id, {
        track: aTrack,
        stop: () => { clearInterval(tick); try { src.disconnect(); } catch { /* abaikan */ } this.tiles.get(id)?.li.classList.remove('is-speaking'); },
      });
    } catch { /* abaikan bila AudioContext dibatasi */ }
  }
  stopMeters() {
    if (this.meters) { for (const m of this.meters.values()) m.stop(); this.meters.clear(); }
    if (this.voiceCtx) { this.voiceCtx.close().catch(() => {}); this.voiceCtx = null; }
  }

  /** Setelah panel berpindah jendela (Chrome Document PiP / jendela samping): gambar dan suara diputar lagi, dan obrolan kembali ke bawah. */
  pindah() {
    this.playAll();
    clearTimeout(this.pindahTimer);
    this.pindahTimer = setTimeout(() => {
      if (this.ended) return;
      for (const [id, t] of this.tiles) {
        const vTr = t.video.srcObject?.getVideoTracks()?.[0];
        if (vTr && vTr.readyState === 'live' && (t.video.paused || t.video.videoWidth === 0)) {
          t.video.srcObject = new MediaStream([vTr]);
          t.video.muted = true;
          t.video.play().catch(() => {});
        }
        if (id !== this.me && t.audio.srcObject && t.audio.paused) this.playAudio(t.audio);
      }
      this.log.scrollTop = this.log.scrollHeight;
    }, 180);
    this.log.scrollTop = this.log.scrollHeight;
  }

  async media(kind) {
    const btn = kind === 'mic' ? this.micBtn : this.camBtn;
    if (!this.mesh || btn.disabled) return;
    // Klik pengguna pada Mic/Kamera juga membuka blokir suara teman bila browser sebelumnya menahannya.
    this.playAll();
    btn.disabled = true;
    // Satu per satu: menekan kamera saat mikrofon masih disiapkan harus tetap dijalankan, bukan hilang.
    const before = this.mediaTurn; let done; this.mediaTurn = new Promise((r) => { done = r; }); await before;
    // Pertanyaan izin hanya muncul di halaman, bukan di jendela melayang.
    if (this.root.ownerDocument !== document && !this.mesh[kind]) { const izin = await navigator.permissions?.query({ name: kind === 'mic' ? 'microphone' : 'camera' }).catch(() => null); if (izin?.state === 'prompt') this.tell(`Buka tab ${MEREK} untuk mengizinkan ${kind === 'mic' ? 'mikrofon' : 'kamera'}.`, 10_000); }
    try { await this.mesh?.toggle(kind, !this.mesh[kind]); } catch (err) {
      let inFrame = false;
      try { inFrame = window.self !== window.top; } catch { inFrame = true; }
      const msg = mediaProblem(err, kind, { inFrame });
      if (err?.name === 'NotAllowedError' && inFrame && this.openPermission) {
        this.tellAction(msg, 'Izinkan di Sebelahan', () => this.openPermission(kind), 10_000);
      } else {
        this.tell(msg, 7000);
      }
    }
    btn.disabled = false; done();
  }

  addChat(c, old = false) {
    if (this.hub.get(c.from) === 'blocked') return;
    const stick = this.log.scrollHeight - this.log.scrollTop - this.log.clientHeight < 60;
    if (c.system) { this.log.append(el('p', { className: 'nb-sys', textContent: c.text })); this.lastFrom = null; }
    else {
      const isi = urai(c.text), besar = isi.length <= 5 && isi.every((x) => x.kode || !x.trim()) && isi.filter((x) => x.kode).length <= 3;
      const text = el('p', { className: `nb-text${besar ? ' is-besar' : ''}`, asli: true }, ...isi.map((x) => { if (!x.kode) return x; const e = el('span', { className: 'nb-emo' }, reaksi(x.kode)); e.setAttribute('role', 'img'); e.setAttribute('aria-label', REAKSI[x.kode]); return e; }));
      if (this.lastFrom === c.from) this.log.lastElementChild.lastElementChild.append(text);
      else this.log.append(el('div', { className: `nb-msg${c.from === this.me ? ' is-me' : ''}` }, seat(c.seat), el('div', {}, el('p', { className: 'nb-who', textContent: c.name, asli: true }), text)));
      this.lastFrom = c.from;
    }
    while (this.log.childElementCount > 200) this.log.firstElementChild.remove();
    if (stick || old || c.from === this.me) this.log.scrollTop = this.log.scrollHeight;
  }
  say() {
    const text = this.input.value.trim();
    if (!text) return;
    if (this.status !== 'online') return this.tell('Kamu sedang offline. Pesanmu masih di sini, kirim lagi setelah tersambung.');
    this.send({ t: 'chat', text }); this.input.value = ''; clearTimeout(this.typeOff); this.typingOn = false;
  }
  // --- Emotikon di dalam pesan ---
  toggleEmo(on = this.emo.hidden) { this.emo.hidden = !on; this.reacts.hidden = on; this.emoBtn.setAttribute('aria-expanded', String(on)); }
  insertEmo(kode, e) {
    const i = this.input, tulis = `:${kode}:`; if (i.value.length + tulis.length > i.maxLength) return;
    i.setRangeText(tulis, i.selectionStart, i.selectionEnd, 'end'); this.noteTyping();
    if (e.detail) i.focus({ preventScroll: true }); // lewat keyboard, fokusnya tetap di kisi supaya bisa memilih lagi
  }

  // --- Teman ---
  setRelations({ list, awal }) {
    for (const [id, rel] of Object.entries(list)) {
      const was = this.hub.get(id), name = this.members.get(id)?.name; this.hub.set(id, rel);
      if (!awal && name && was !== rel) { if (rel === 'incoming') this.tell(`${name} mau berteman. Klik gambarnya untuk menjawab.`, 8000); if (rel === 'friend') this.tell(`Kamu dan ${name} sekarang berteman.`); }
      if (this.sheetKind === id) this.openPerson(id);
    }
  }
  openSheet(kind, judul, ...isi) {
    const baru = this.sheet.hidden; this.sheetKind = kind; if (baru) this.sheetFrom = this.root.ownerDocument.activeElement;
    const close = el('button', { type: 'button', className: 'nb-x', onclick: () => this.closeSheet() }, icon('close')); close.setAttribute('aria-label', 'Tutup');
    const box = el('div', { className: 'nb-lembar', tabIndex: -1 }, el('div', { className: 'nb-lembar-atas' }, ...[judul].flat(), close), ...isi); box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', [judul].flat().at(-1).textContent);
    this.sheet.replaceChildren(box); this.sheet.hidden = false; this.sheet.classList.toggle('is-baru', baru);
    for (const e of this.root.children) if (e !== this.sheet && e !== this.note && e !== this.cover) e.inert = true;
    box.focus({ preventScroll: true });
  }
  closeSheet(kembali = true) {
    if (this.sheet.hidden) return;
    this.sheet.hidden = true; this.sheetKind = null; for (const e of this.root.children) e.inert = false;
    if (kembali) this.sheetFrom?.focus?.({ preventScroll: true });
  }
  openPerson(id, yakin = false) {
    const m = this.members.get(id); if (!m) return this.closeSheet();
    const rel = this.hub.get(id) || 'none', tombol = (text, cls, onclick) => el('button', { type: 'button', className: cls, disabled: !onclick, textContent: text, onclick });
    const nama = el('h2', { textContent: m.name, asli: true }), aksi = (aksi) => this.send({ t: 'teman', to: id, aksi });
    if (yakin) return this.openSheet(id, [seat(m.seat), nama], el('p', { textContent: `Dia tidak bisa mengundangmu atau mengirim permintaan teman, dan pesan barunya tidak terlihat olehmu.${this.isHost ? ' Dia juga akan dikeluarkan dari party ini.' : ''}` }), tombol('Blokir', 'nb-go', () => { aksi('blokir'); this.closeSheet(); this.tell(`Kamu memblokir ${m.name}.`); }), tombol('Batal', 'nb-polos', () => this.openPerson(id)));
    if (rel === 'blocked') return this.openSheet(id, [seat(m.seat), nama], el('p', { textContent: 'Kamu memblokir orang ini. Blokirnya bisa dibuka di halaman Teman.' }));
    this.openSheet(id, [seat(m.seat), nama], { none: () => tombol('Tambah teman', 'nb-go', () => aksi('minta')), incoming: () => tombol('Terima permintaan teman', 'nb-go', () => aksi('minta')), sent: () => tombol('Permintaan terkirim', 'nb-go'), friend: () => tombol('Teman', 'nb-go') }[rel](), tombol('Blokir', 'nb-polos', () => this.openPerson(id, true)));
  }
  openFriends() {
    if (this.requireFilm && !this.hasFilm) return this.tell('Putar filmnya dulu sebelum mengundang teman.');
    this.invited = new Set(); this.friends = null; this.openSheet('teman', el('h2', { textContent: 'Undang teman' }), this.friendBox = el('div', { className: 'nb-teman' })); this.paintFriends(); this.send({ t: 'daftar-teman' });
  }
  paintFriends() {
    if (this.sheetKind !== 'teman') return;
    const list = this.friends, fokus = this.friendBox.contains(this.root.ownerDocument.activeElement) && this.root.ownerDocument.activeElement.dataset.id;
    if (!list) return this.friendBox.replaceChildren(el('p', { textContent: this.status === 'online' ? 'Memuat daftar teman' : 'Kamu sedang offline. Daftar temanmu muncul setelah tersambung.' }));
    if (!list.length) return this.friendBox.replaceChildren(el('p', { textContent: 'Belum ada teman di sini. Salin link untuk mengundang siapa saja.' }));
    const urut = { party: 0, online: 0, offline: 1 };
    this.friendBox.replaceChildren(el('ul', {}, ...[...list].sort((a, b) => urut[a.status] - urut[b.status]).map((f) => {
      const sudah = this.invited.has(f.id), b = el('button', { type: 'button', className: 'nb-undang', data: { id: f.id }, textContent: sudah ? 'Diundang' : 'Undang', disabled: sudah, onclick: () => this.send({ t: 'undang', id: f.id }) }); b.setAttribute('aria-label', `${sudah ? 'Diundang' : 'Undang'} ${f.name}`);
      return el('li', {}, seat(f.seat), el('div', {}, el('b', { textContent: f.name, asli: true }), el('span', { textContent: f.disini ? 'Di party ini' : { party: 'Sedang di party', online: 'Online' }[f.status] || 'Offline', data: { status: f.status } })), f.disini ? null : b);
    })));
    if (fokus) this.friendBox.querySelector(`[data-id="${fokus}"]`)?.focus();
  }

  noteTyping() {
    if (!this.typingOn) { this.typingOn = true; this.send({ t: 'typing', on: true }); }
    clearTimeout(this.typeOff); this.typeOff = setTimeout(() => { this.typingOn = false; this.send({ t: 'typing', on: false }); }, 2500);
  }
  setTyping(id, on) {
    clearTimeout(this.typers.get(id)); this.typers.delete(id);
    if (on) this.typers.set(id, setTimeout(() => this.setTyping(id, false), 6000));
    const names = [...this.typers.keys()].map((k) => this.members.get(k)?.name).filter(Boolean);
    this.typing.textContent = names.length > 2 ? 'Beberapa orang sedang mengetik' : names.length ? `${names.join(' dan ')} sedang mengetik` : '';
  }
  showReaction(id, kode) {
    const t = this.tiles.get(id);
    if (!t || !Object.hasOwn(REAKSI, kode)) return;
    const e = el('span', { className: 'nb-pop' }, reaksi(kode)); t.li.append(e); setTimeout(() => e.remove(), 1800);
    this.emit('react', { kode, name: this.members.get(id)?.name });
  }
  async copyInvite() {
    if (this.requireFilm && !this.hasFilm) return this.tell('Putar filmnya dulu sebelum membagikan link party.');
    const d = this.root.ownerDocument; // papan klip hanya melayani jendela yang sedang dipakai
    try { await d.defaultView.navigator.clipboard.writeText(this.invite); this.flash('Tersalin'); } catch {
      // Izin papan klip bisa ditolak; salin lewat pilihan teks.
      const i = el('input', { value: this.invite, className: 'nb-ghost' }); this.root.append(i); i.select();
      const ok = d.execCommand('copy'); i.remove();
      if (ok) this.flash('Tersalin'); else this.tell(this.invite, 20_000);
    }
  }
  flash() { this.copyBtn.replaceChildren(icon('check')); this.tell('Link undangan tersalin.'); clearTimeout(this.flashT); this.flashT = setTimeout(() => { this.copyBtn.replaceChildren(icon('link')); }, 2000); }
  tell(text, ms = 5000) { this.note.textContent = text; this.note.hidden = false; clearTimeout(this.noteT); this.noteT = setTimeout(() => { this.note.hidden = true; }, ms); }
  tellAction(text, label, fn, ms = 9000) {
    const btn = el('button', { type: 'button', className: 'nb-note-btn', textContent: label, onclick: () => { this.note.hidden = true; fn(); } });
    this.note.replaceChildren(el('span', { textContent: text }), btn);
    this.note.hidden = false;
    clearTimeout(this.noteT);
    this.noteT = setTimeout(() => { this.note.hidden = true; }, ms);
  }
  showCover(head, text, action, fn) {
    this.cover.replaceChildren(el('h2', { textContent: head }), el('p', { textContent: text }), ...(action ? [el('button', { type: 'button', className: 'nb-go', textContent: action, onclick: fn })] : []));
    this.cover.hidden = false;
  }
  hideCover() { this.cover.hidden = true; }
}
