# Memasang Sebelahan di internet

Supaya orang di komputer lain bisa ikut, situsnya perlu alamat `https`. Pengguna cukup membuka situsnya, tidak ada yang dipasang.

## 1. Siapkan domain dan hosting

Hosting apa pun yang mendukung WebSocket dan penyimpanan tetap bisa dipakai.

## 2. Jalankan server

- Pakai `Dockerfile` yang tersedia.
- Pasang penyimpanan tetap di `/app/data`. Di situ basis data akun disimpan.
- Jalankan **satu** instans saja. Ruang party ada di memori server, jadi beberapa instans tidak saling melihat.

| Variabel | Isi |
|---|---|
| `PUBLIC_URL` | `https://DOMAIN-ANDA`. Mengaktifkan cookie Secure dan HSTS |
| `PORT` | Port yang diminta hosting, bawaan 8787 |
| `TRUST_PROXY` | `1` bila di belakang proxy yang mengisi `X-Forwarded-For` |
| `TURN_URL`, `TURN_SECRET` | Server TURN (misalnya coturn) supaya kamera jalan di jaringan kantor atau seluler yang ketat |
| `FIREBASE_PROJECT_ID`, `FIREBASE_API_KEY`, `FIREBASE_AUTH_DOMAIN` | Login Google, lihat [FIREBASE.md](FIREBASE.md). Tambahkan domain Anda di Authorized domains |

## 3. Sebelum mengajak banyak orang

Uji tiap layanan berbayar dengan dua akun asli: buat party, gabung, putar bareng, jeda, dan atur waktu. Panel melayang juga butuh `https`.
