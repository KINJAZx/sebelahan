// Memeriksa token masuk dari Firebase Authentication tanpa pustaka tambahan.
// Aturannya: https://firebase.google.com/docs/auth/admin/verify-id-tokens#verify_id_tokens_using_a_third-party_jwt_library
import { createPublicKey, verify } from 'node:crypto';
import { AccountError } from './accounts.js';

const KUNCI = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
const BARU = 600; // detik sejak pengguna memilih akun Google
const GAGAL = 'Gagal masuk dengan Google. Coba lagi.';

/** Pengaturan Firebase dari variabel lingkungan, atau null bila belum diisi. Isinya memang dikirim ke browser. */
export function firebaseConfig(env) {
  const projectId = (env.FIREBASE_PROJECT_ID || '').trim(), apiKey = (env.FIREBASE_API_KEY || '').trim(), authDomain = (env.FIREBASE_AUTH_DOMAIN || `${projectId}.firebaseapp.com`).trim();
  if (!projectId || !apiKey) return null;
  if (!/^[a-z0-9-]+$/.test(projectId) || !/^[\w-]+$/.test(apiKey) || !/^[a-z0-9.-]+$/i.test(authDomain)) throw new Error('Isian FIREBASE_ di .env tidak dikenali. Salin lagi dari Firebase, tanpa tanda kutip atau https://.');
  return { apiKey, authDomain, projectId };
}

async function ambilKunci() {
  const r = await fetch(KUNCI, { signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`Kunci Google tidak terbaca: ${r.status}`);
  const umur = Number(/max-age=(\d+)/.exec(r.headers.get('cache-control') || '')?.[1] || 3600);
  return { keys: (await r.json()).keys, umur };
}

/** Mengembalikan fungsi token → { sub, email, name }. Token yang tidak sah ditolak dengan AccountError. */
export function pemeriksaGoogle(projectId, { ambil = ambilKunci, now = Date.now } = {}) {
  let simpan = { keys: [], sampai: 0, sejak: 0 };
  const cari = async (kid) => {
    const ada = () => simpan.keys.find((k) => k.kid === kid);
    // Kunci Google berganti berkala. Kunci yang tidak dikenal boleh memicu pengambilan ulang, tapi paling sering semenit sekali.
    if (now() > simpan.sampai || (!ada() && now() - simpan.sejak > 60_000)) { const { keys, umur } = await ambil(); simpan = { keys, sampai: now() + umur * 1000, sejak: now() }; }
    return ada();
  };
  return async (token) => {
    const tolak = () => { throw new AccountError(null, GAGAL, 401); };
    const bagian = typeof token === 'string' ? token.split('.') : [];
    if (bagian.length !== 3) tolak();
    let kepala, isi; try { [kepala, isi] = bagian.slice(0, 2).map((b) => JSON.parse(Buffer.from(b, 'base64url'))); } catch { tolak(); }
    if (kepala?.alg !== 'RS256' || typeof kepala.kid !== 'string' || !isi) tolak();
    const kunci = await cari(kepala.kid); if (!kunci) tolak();
    if (!verify('RSA-SHA256', Buffer.from(`${bagian[0]}.${bagian[1]}`), createPublicKey({ key: kunci, format: 'jwk' }), Buffer.from(bagian[2], 'base64url'))) tolak();
    const t = now() / 1000;
    if (isi.aud !== projectId || isi.iss !== `https://securetoken.google.com/${projectId}` || !(isi.exp > t) || !(isi.iat <= t + 60) || !(isi.auth_time <= t + 60)) tolak();
    if (t - isi.auth_time > BARU) throw new AccountError(null, 'Proses masuk dengan Google terlalu lama. Coba lagi.', 401);
    const sub = isi.firebase?.identities?.['google.com']?.[0];
    if (isi.firebase?.sign_in_provider !== 'google.com' || !sub || !isi.email || isi.email_verified !== true) tolak();
    return { sub: String(sub), email: isi.email, name: typeof isi.name === 'string' ? isi.name : '' };
  };
}
