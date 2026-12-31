// Satu-satunya tempat yang menentukan video mana yang diterima Sebelahan.
// `account: true` berarti penonton harus masuk ke akun layanan itu, di situs resminya.
// `web: true` berarti videonya boleh diputar di dalam ruang party. Yang lain dibuka di tab layanan itu sendiri.
// Dipakai server (validasi) dan web.

const clean = (p) => p.replace(/\/+$/, '');

export const SERVICES = [
  {
    id: 'youtube', name: 'YouTube', home: 'https://www.youtube.com/', web: true, account: false,
    hosts: ['www.youtube.com', 'youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be'],
    parse(u) {
      const id = u.hostname === 'youtu.be' ? u.pathname.slice(1).split('/')[0]
        : u.pathname === '/watch' ? u.searchParams.get('v')
        : (u.pathname.match(/^\/(?:shorts|live|embed)\/([^/]+)/) || [])[1];
      return id && /^[\w-]{11}$/.test(id) ? { videoId: id, url: `https://www.youtube.com/watch?v=${id}` } : null;
    },
  },
  {
    id: 'netflix', name: 'Netflix', home: 'https://www.netflix.com/browse', login: 'https://www.netflix.com/login', account: true,
    hosts: ['www.netflix.com'],
    parse(u) {
      const m = u.pathname.match(/^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?watch\/(\d+)/i);
      return m && { videoId: m[1], url: `https://www.netflix.com/watch/${m[1]}` };
    },
  },
  {
    id: 'disney', name: 'Disney+', home: 'https://www.disneyplus.com/home', login: 'https://www.disneyplus.com/login', account: true,
    hosts: ['www.disneyplus.com'],
    parse(u) {
      const m = u.pathname.match(/^\/(?:[a-z]{2}-[a-z]{2}\/)?(play|video)\/([\w-]{8,64})/i);
      return m && { videoId: m[2], url: `https://www.disneyplus.com/${m[1].toLowerCase()}/${m[2]}` };
    },
  },
  {
    id: 'hotstar', name: 'Disney+ Hotstar', home: 'https://www.hotstar.com/', account: true,
    hosts: ['www.hotstar.com', 'www.apps.disneyplus.com', 'apps.disneyplus.com'],
    parse(u) {
      const p = clean(u.pathname);
      if (!/^\/[\w\-/%]+$/.test(p) || !/\/watch$/.test(p)) return null;
      const id = (p.match(/\/(\d{6,})(?:\/|$)(?!.*\/\d{6,}\/)/) || [])[1];
      return id ? { videoId: id, url: `https://${u.hostname}${p}` } : null;
    },
  },
  {
    id: 'hbomax', name: 'HBO Max', home: 'https://play.hbomax.com/', account: true,
    hosts: ['play.hbomax.com', 'play.max.com'],
    parse(u) {
      const m = u.pathname.match(/^\/video\/watch\/([\w-]{8,64})(?:\/([\w-]{8,64}))?/);
      return m && { videoId: m[1], url: `https://${u.hostname}/video/watch/${m[1]}${m[2] ? '/' + m[2] : ''}` };
    },
  },
  {
    id: 'prime', name: 'Prime Video', home: 'https://www.primevideo.com/', account: true,
    hosts: ['www.primevideo.com'],
    parse(u) {
      const m = u.pathname.match(/\/detail\/(?:[^/]+\/)?([A-Z0-9]{10,40})(?:\/|$)/);
      return m && { videoId: m[1], url: `https://www.primevideo.com/detail/${m[1]}` };
    },
  },
  {
    id: 'vidio', name: 'Vidio', home: 'https://www.vidio.com/', login: 'https://www.vidio.com/users/login', account: true,
    hosts: ['www.vidio.com'],
    parse(u) {
      const m = u.pathname.match(/^\/(watch|live)\/(\d+)(-[\w-]+)?/);
      return m && { videoId: `${m[1]}-${m[2]}`, url: `https://www.vidio.com/${m[1]}/${m[2]}${m[3] || ''}` };
    },
  },
  {
    id: 'viu', name: 'Viu', home: 'https://www.viu.com/', account: true,
    hosts: ['www.viu.com'],
    parse(u) {
      const m = u.pathname.match(/^\/ott\/([\w-]+(?:\/[\w-]+)?)\/vod\/(\d+)(\/[\w\-%.]*)?/);
      return m && { videoId: m[2], url: `https://www.viu.com/ott/${m[1]}/vod/${m[2]}${m[3] || '/'}` };
    },
  },
];

export const serviceById = (id) => SERVICES.find((s) => s.id === id) || null;

export function serviceForHost(host) {
  return SERVICES.find((s) => s.hosts.includes(host)) || null;
}

/** Mengubah link apa pun menjadi video yang dikenal, atau null. */
export function resolveVideo(input) {
  if (typeof input !== 'string') return null;
  const raw = input.trim();
  if (!raw || raw.length > 2048) return null;
  let u;
  try { u = new URL(/^[a-z][a-z\d+.-]*:/i.test(raw) ? raw : `https://${raw}`); } catch { return null; }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  if (u.username || u.password || u.port) return null;
  const service = serviceForHost(u.hostname.toLowerCase());
  const hit = service && service.parse(u);
  return hit ? { service: service.id, videoId: hit.videoId, url: hit.url } : null;
}

/** Party yang baru memilih layanannya; videonya dipilih kemudian. */
export function openService(id) {
  const s = serviceById(id); return s ? { service: s.id, videoId: '', url: s.home } : null;
}
