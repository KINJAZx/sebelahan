# Menyambungkan login Google lewat Firebase

Kodenya sudah siap. Yang kurang hanya tiga isian dari proyek Firebase milik Anda. Waktunya sekitar 5 menit dan paket gratisnya cukup.

## 1. Buat proyek

1. Buka https://console.firebase.google.com dan masuk dengan akun Google Anda.
2. Tekan **Create a project**, beri nama `Sebelahan`, lalu ikuti sampai selesai. Google Analytics tidak perlu.

## 2. Nyalakan login Google

1. Di menu kiri, buka **Authentication**, lalu tekan **Get started**.
2. Di tab **Sign-in method**, pilih **Google**, nyalakan, isi nama publik `Sebelahan` dan email dukungan, lalu tekan **Save**.

Nama publik itu yang dilihat pengguna di jendela Google.

## 3. Ambil isiannya

1. Tekan ikon roda gigi, lalu **Project settings**.
2. Di bagian **Your apps**, tekan ikon web `</>`, beri nama `Sebelahan`, lalu **Register app**. Firebase Hosting tidak perlu dicentang.
3. Firebase menampilkan `firebaseConfig`. Yang dipakai hanya `projectId`, `apiKey`, dan `authDomain`.

## 4. Tempel ke `.env`

Di folder proyek, salin `.env.example` menjadi `.env`:

```bash
cp .env.example .env
```

Buka `.env` dan isi tanpa tanda kutip dan tanpa `https://`:

```
FIREBASE_PROJECT_ID=isi projectId
FIREBASE_API_KEY=isi apiKey
FIREBASE_AUTH_DOMAIN=isi authDomain
```

Mulai ulang server dengan `npm start`, buka `/sign-in`, lalu tekan **Lanjut dengan Google**.

`apiKey` milik Firebase memang terlihat di browser dan bukan kata sandi. Yang tidak boleh dibagikan adalah berkas *service account*. Sebelahan tidak memerlukannya.

## 5. Saat situs terbit

- Di **Authentication > Settings > Authorized domains**, tambahkan domain Anda. `localhost` juga perlu ada di daftar itu selama Anda menguji di komputer sendiri.
- Isi tiga variabel yang sama di pengaturan hosting. Berkas `.env` tidak ikut ke Docker.

## Kalau tidak jalan

| Pesan di layar | Penyebab |
|---|---|
| "isn’t connected yet" | `.env` belum diisi, atau server belum dimulai ulang |
| "isn’t turned on yet" | Langkah 2 belum disimpan |
| "isn’t approved for Google sign-in" | Domain belum ada di Authorized domains |
| "blocked the Google window" | Izinkan pop-up untuk situs ini di browser |

## Cara kerjanya

- Browser membuka jendela Google lewat Firebase dan menerima token. Server memeriksa tanda tangan, proyek, umur, dan email token itu di `server/google.js`, lalu membuat sesi Sebelahan biasa. Firebase tidak menyimpan sesi di browser.
- Kalau email Google itu sudah punya akun bersandi, sandinya diminta sekali. Pemilik yang lupa bisa membuang sandi lama, dan semua perangkat lain keluar. Akun tidak digabung diam-diam, karena email di pendaftaran biasa tidak pernah dibuktikan.
- Akun Google tidak punya sandi. Menghapusnya dikonfirmasi lewat Google.
- Pustaka Firebase dilayani server sendiri dari `web/js/vendor/`. Setelah memperbarui paket `firebase`, jalankan `npm run build:firebase`.
