# Pencarian YouTube

Beranda video di ruang party jalan tanpa pengaturan apa pun. Isinya video terbaru dari channel yang tercatat di `server/youtube.js`, dan bisa ditambah di sana.

Supaya kotak **Cari video** menjangkau seluruh YouTube, buat kunci gratis:

1. Buka [Google Cloud Console](https://console.cloud.google.com/apis/library/youtube.googleapis.com), pilih proyekmu, lalu aktifkan **YouTube Data API v3**.
2. Buka **Credentials**, buat **API key**, lalu batasi hanya untuk YouTube Data API v3.
3. Isi `YOUTUBE_API_KEY` di berkas `.env`, lalu mulai ulang server.

Jatah gratisnya terbatas per hari. Hasil pencarian disimpan satu jam supaya hemat, dan bila jatahnya habis, pencarian kembali menyaring video di beranda.
