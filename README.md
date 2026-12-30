<div align="center">

<img src="web/assets/ikon.svg" alt="" width="84" height="84">

# Sebelahan

**Beda kota, tetap sebelahan.**

Nonton bareng teman langsung dari browser. Video berjalan di detik yang sama,<br>sambil ngobrol lewat chat, kamera, dan mikrofon. Tidak ada yang perlu dipasang.

![Node.js 24+](https://img.shields.io/badge/Node.js-24%2B-3D0717?style=flat-square&logo=nodedotjs&logoColor=FFB1C8)
![Tanpa framework](https://img.shields.io/badge/framework-tanpa-FF5C2E?style=flat-square&labelColor=3D0717)
![Bahasa Indonesia](https://img.shields.io/badge/bahasa-Indonesia-A9D0FF?style=flat-square&labelColor=3D0717)

<br>

<img src="docs/gambar/beranda.webp" alt="Beranda Sebelahan: lima jendela menampilkan satu film yang sama, dan satu jendela tertinggal tiga detik" width="100%">

</div>

## Yang bisa dilakukan

| | |
| --- | --- |
| **Mulai sekali klik** | Klik logo layanannya, ruang partynya langsung jadi. Kirim link-nya, dan teman tinggal masuk. |
| **YouTube serempak sendiri** | Pilih video dari beranda di dalam ruang. Putar, jeda, dan geser berlaku untuk semua orang. |
| **Netflix dan lainnya** | Filmnya terbuka di tabnya sendiri. Panel party melayang di atasnya, dan hitung mundur membuat semua menekan putar bersamaan. |
| **Ngobrol sambil nonton** | Chat, 12 emotikon popcorn, kamera, dan mikrofon. Panelnya bisa ditutup kapan saja. |
| **Teman** | Tambah teman dari party atau lewat link pribadi, lalu undang langsung dari panel. |
| **249 bahasa** | Situsnya bisa diterjemahkan lewat Google Translate. |

Layanan yang didukung: YouTube, Netflix, Disney+, Disney+ Hotstar, HBO Max, Prime Video, Vidio, dan Viu.

<img src="docs/gambar/ngobrol.webp" alt="Film diputar di kiri, panel party dengan empat penonton dan chat di kanan" width="100%">

<table>
<tr>
<td width="50%"><img src="docs/gambar/panel.webp" alt="Panel melayang menghitung mundur, di atas daftar penonton dan chat"></td>
<td width="50%"><img src="docs/gambar/hp.webp" alt="Beranda Sebelahan di layar HP"></td>
</tr>
<tr>
<td align="center"><b>Panel melayang dengan hitung mundur</b></td>
<td align="center"><b>Rapi di layar HP</b></td>
</tr>
</table>

## Cara kerjanya

```mermaid
flowchart LR
  A[Kamu] -- putar, jeda, chat --> S((Server party))
  B[Temanmu] -- putar, jeda, chat --> S
  S -- posisi yang sama --> A
  S -- posisi yang sama --> B
  A <-- kamera dan mikrofon, langsung --> B
  A -. akun sendiri .-> L[Layanan streaming]
  B -. akun sendiri .-> L
```

- **Yang disamakan hanya waktunya.** Server menyimpan status putar dan posisi detik, lalu setiap browser mengejar posisi itu dengan jam yang sudah dikalibrasi.
- **Filmnya tidak pernah lewat Sebelahan.** Setiap orang menonton dari akunnya sendiri. Tidak ada siaran ulang, rekaman, atau unduhan.
- **Kamera dan mikrofon tersambung antarbrowser** lewat WebRTC.

Netflix dan layanan berbayar lain tidak mengizinkan situs lain menampilkan atau mengendalikan filmnya. Karena itu di sana setiap orang menekan putar sendiri, dibantu hitung mundur. Panel melayang butuh Chrome atau Edge di komputer.

## Menjalankan di komputer sendiri

Butuh [Node.js](https://nodejs.org) 24 atau lebih baru.

```bash
git clone https://github.com/KINJAZx/sebelahan.git
```

```bash
cd sebelahan && npm install
```

```bash
npm start
```

Buka http://localhost:8787, buat akun, lalu klik **Mulai party**.

### Pengaturan

Semuanya opsional. Salin `.env.example` menjadi `.env`, lalu isi yang dibutuhkan.

| Variabel | Gunanya |
| --- | --- |
| `FIREBASE_PROJECT_ID`, `FIREBASE_API_KEY`, `FIREBASE_AUTH_DOMAIN` | Tombol **Lanjut dengan Google** ([panduan](docs/FIREBASE.md)) |
| `YOUTUBE_API_KEY` | Pencarian ke seluruh YouTube ([panduan](docs/YOUTUBE.md)) |
| `TURN_URL`, `TURN_SECRET` | Kamera di jaringan yang ketat, misalnya kantor |

## Menguji

```bash
npm test
```

```bash
npm run test:e2e
```

Uji pertama memeriksa aturan party, akun, dan server. Uji kedua membuka Google Chrome dengan dua akun sungguhan: membuat party, menonton serempak, chat, kamera, dan tampilan dari 320 sampai 1440 px. Situs Netflix di dalamnya tiruan, sedangkan YouTube dan Google Translate asli, jadi butuh internet.

## Isi proyek

```
server/    Halaman, akun, API, dan WebSocket
shared/    Aturan sinkronisasi, daftar layanan, dan panel party
web/       HTML, CSS, dan JavaScript tanpa framework
tests/     Uji unit dan uji di browser
docs/      Panduan dan spesifikasi
```

| Dokumen | Isi |
| --- | --- |
| [MASTER-PROMPT.md](docs/MASTER-PROMPT.md) | Spesifikasi produk dan desain |
| [PASANG-DI-INTERNET.md](docs/PASANG-DI-INTERNET.md) | Menerbitkan situsnya |
| [FIREBASE.md](docs/FIREBASE.md) | Login Google |
| [YOUTUBE.md](docs/YOUTUBE.md) | Pencarian YouTube |

Nama produk hanya ditulis di `shared/merek.js`. Setelah diubah, mulai ulang server.

## Privasi

Sebelahan tidak pernah meminta atau menyimpan kata sandi Netflix, YouTube, atau layanan lain. Sandi akun Sebelahan disimpan sebagai hash scrypt. Tidak ada iklan atau pelacak.

---

<sub>Sebelahan tidak berafiliasi dengan, disponsori, atau didukung oleh Netflix, YouTube, Disney+, Disney+ Hotstar, HBO Max, Prime Video, Vidio, maupun Viu. Nama dan logonya adalah merek dagang pemilik masing-masing ([sumber logo](shared/logo/SUMBER.md)).</sub>
