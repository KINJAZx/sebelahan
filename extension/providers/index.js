import { serviceForHost } from '../../shared/services.js';
import { netflixAdapter } from './netflix.js';
import { youtubeAdapter } from './youtube.js';
import { disneyAdapter, hbomaxAdapter, hotstarAdapter, primeAdapter, vidioAdapter, viuAdapter } from './others.js';

const MAP = {
  netflix: netflixAdapter,
  youtube: youtubeAdapter,
  disney: disneyAdapter,
  hotstar: hotstarAdapter,
  hbomax: hbomaxAdapter,
  prime: primeAdapter,
  vidio: vidioAdapter,
  viu: viuAdapter,
};

export function getProviderAdapter(hostname = location.hostname) {
  const s = serviceForHost(hostname.toLowerCase());
  return s ? MAP[s.id] || null : null;
}
