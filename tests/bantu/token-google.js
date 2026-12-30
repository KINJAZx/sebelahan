// Token tiruan dengan kunci yang dibuat saat uji berjalan. Bentuknya sama dengan token Firebase.
import { generateKeyPairSync, sign } from 'node:crypto';
export const PROYEK = 'sebelahan-uji';
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
export const KUNCI = { ...publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'RS256' };
export const ambil = async () => ({ keys: [KUNCI], umur: 3600 });
const b64 = (x) => Buffer.from(JSON.stringify(x)).toString('base64url');
export function token({ sub = 'g-1', email = 'ayu@gmail.test', name = 'Ayu Lestari', kepala = {}, kunci = privateKey, ...lain } = {}) {
  const t = Math.floor(Date.now() / 1000);
  const isi = `${b64({ alg: 'RS256', kid: 'k1', typ: 'JWT', ...kepala })}.${b64({ iss: `https://securetoken.google.com/${PROYEK}`, aud: PROYEK, auth_time: t, iat: t, exp: t + 3600, sub: `fb-${sub}`, email, email_verified: true, name, firebase: { identities: { 'google.com': [sub], email: [email] }, sign_in_provider: 'google.com' }, ...lain })}`;
  return `${isi}.${sign('RSA-SHA256', Buffer.from(isi), kunci).toString('base64url')}`;
}
