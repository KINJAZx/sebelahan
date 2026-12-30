// Sumber web/js/vendor/firebase-masuk.js. Hanya bagian Firebase yang dipakai: memilih akun Google di jendela kecil.
import { initializeApp } from 'firebase/app';
import { browserPopupRedirectResolver, GoogleAuthProvider, inMemoryPersistence, initializeAuth, signInWithPopup, signOut } from 'firebase/auth';

export function siapkan(config) {
  // Sesi pengguna dipegang server Sebelahan, jadi Firebase tidak menyimpan apa pun di browser.
  const auth = initializeAuth(initializeApp(config), { persistence: inMemoryPersistence, popupRedirectResolver: browserPopupRedirectResolver });
  auth.useDeviceLanguage();
  const google = new GoogleAuthProvider(); google.setCustomParameters({ prompt: 'select_account' });
  return async () => {
    const { user } = await signInWithPopup(auth, google), token = await user.getIdToken(), { email } = user;
    signOut(auth).catch(() => {}); return { token, email };
  };
}
