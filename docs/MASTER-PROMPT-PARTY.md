# Master prompt: pilih tontonan, party otomatis, dan teman

Tempel seluruh isi di bawah garis ke agen coding yang bekerja di folder proyek Sebelahan. Urutan kerjanya ada di [RENCANA-PARTY.md](RENCANA-PARTY.md).

---

## Peran dan tujuan

Kamu adalah product engineer, insinyur real-time, dan design lead untuk **Sebelahan**. Baca `docs/MASTER-PROMPT.md` lebih dulu. Semua batas, keamanan, warna, huruf, dan aturan tata letak di sana tetap berlaku. Bila dokumen ini berbeda soal alur party, dokumen ini yang menang.

Tujuan: pengguna memilih layanan, memilih film, dan partynya langsung jadi. Setelah itu ia mengobrol, mengundang, dan berteman tanpa meninggalkan filmnya.

Lanjutkan kode yang ada. Jangan menulis ulang sinkronisasi, kamera, atau panel. Jangan menambah framework atau dependensi produksi.

## Batas

- Jangan membaca, mengisi, atau menyimpan data masuk layanan streaming. Jangan menebak status masuknya. Cukup beri tahu pengguna bahwa ia mungkin perlu masuk.
- Tidak ada ekstensi atau aplikasi yang harus dipasang. Jangan mencoba mengendalikan atau membaca tab layanan.
- Jangan mengirim alamat atau judul video ke server sebelum party dibuat.
- Jangan pernah mengirim `uid` atau email pengguna lain ke klien.
- Teks antarmuka berbahasa Indonesia yang alami. Komentar kode berbahasa Indonesia.

## 1. Memilih tontonan

### Halaman `/start`

- Papan 4×2 berisi logo layanan, di layar kecil 2×4. Seluruh petak bisa diklik dan dipakai dengan keyboard.
- Tidak ada kolom link di halaman ini. Satu klik pada logo langsung membuat party.
- Klik Netflix atau layanan berbayar lain: tab layanannya terbuka dan panel party melayang di atasnya. Halaman `/start` menjadi ruang party di tempat, karena jendela melayang tertutup bila halamannya berpindah.
- Klik YouTube: ruang party terbuka di beranda video. Klik satu video, dan videonya diputar untuk semua orang.

### Beranda YouTube

- Isinya video terbaru dari channel di `server/youtube.js`, lewat umpan resmi YouTube, tanpa Shorts. Bisa disaring per jenis.
- Pencarian ke seluruh YouTube butuh `YOUTUBE_API_KEY` (lihat [YOUTUBE.md](YOUTUBE.md)). Tanpa kunci, pencarian menyaring beranda. Link yang ditempel di kotak pencarian juga diterima.
- "Ganti video" membuka beranda lagi tanpa menghentikan yang sedang diputar.

### Sidebar

- Tertutup selama memilih video, lalu terbuka sendiri begitu video dipilih.
- Bisa ditutup lewat tanda silang dan dibuka lagi lewat tombol di tepi video. Pesan yang masuk selama tertutup dihitung di tombol itu.

### Ruang untuk layanan yang tidak bisa ditampilkan di situs lain

- **Buka {layanan}** membuka tab film dan panel melayang dengan satu klik.
- **Jam bersama** menunjukkan waktu party. "Putar bareng" memulai hitungan 5 detik dengan bunyi, "Jeda bareng" menghentikannya, dan "Atur waktu" menerima `12:30`, `1:02:30`, atau menit.
- Saat dijeda, namanya disebut: "Nisa menjeda. Jeda filmmu juga."
- Judul atau link film bisa ditulis kapan saja, dan semua orang melihatnya.
- Tanpa Document Picture-in-Picture (HP, Safari, Firefox), tombol melayang tidak ditampilkan dan pengguna disarankan menaruh jendela bersebelahan.
- Video YouTube yang dilarang diputar di situs lain memakai cara yang sama.

## 2. Sidebar

Rujukan tampilannya adalah gambar panel yang disetujui pengguna. Pertahankan susunannya:

```
┌────────────────────────────────────┐
│ Judul film         [Salin link] [+] │
│ ● Tersambung                       │
│ [foto] [foto] [foto] [foto]        │
│ Kamu   Nisa   Raka   Mochi         │
│ Host                               │
├────────────────────────────────────┤
│ obrolan                            │
│                                    │
│  6 reaksi cepat                    │
│ [ Tulis pesan      (☺) (kirim)] │
│  Mic    Kamera    Kunci   Keluar   │
└────────────────────────────────────┘
```

(☺ di gambar hanya penanda. Ikon aslinya digambar sebagai vektor, bukan emoji sistem.)

- **Foto orang** menjadi tombol. Menunya: `Tambah teman`, `Permintaan terkirim`, `Terima permintaan`, atau `Teman` sesuai hubungan, lalu `Blokir`. Foto sendiri tidak punya menu.
- **Tombol +** berlabel "Undang teman". Isinya daftar teman dengan tombol `Undang`, yang berubah menjadi `Diundang`, dan `Di party ini` untuk yang sudah hadir. Bila belum punya teman: "Belum ada teman di sini. Salin link untuk mengundang siapa saja."
- Menu dan daftar muncul di dalam panel, tidak keluar dari tepinya. Escape menutup dan mengembalikan fokus.
- Kamera dan mikrofon mati sampai pengguna menyalakannya sendiri. Batas 8 orang tetap.

### Emotikon

- Tambah enam gambar di `shared/reaksi.js` dengan gaya popcorn yang sama: `senyum`, `marah`, `bosan`, `mikir`, `keren`, `tidur` (Ngantuk). Total 12.
- Tombol di kotak pesan membuka kisi 6×2. Memilih satu menyisipkan kode seperti `:senyum:` di posisi kursor.
- Saat ditampilkan, kode yang dikenal menjadi SVG 22 px. Pesan yang hanya berisi 1 sampai 3 emotikon tampil 44 px. Kode yang tidak dikenal tetap menjadi teks.
- Susun dari simpul DOM. Jangan memakai `innerHTML` untuk isi obrolan.
- Setiap emotikon punya nama untuk pembaca layar.
- Reaksi cepat tetap enam yang lama dan tetap muncul di atas foto pengirimnya.

## 3. Teman

### Data

```sql
CREATE TABLE IF NOT EXISTS friends(
  id TEXT PRIMARY KEY,
  a TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  b TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  asked_by TEXT NOT NULL, hidden INTEGER NOT NULL DEFAULT 0, accepted_at INTEGER, created_at INTEGER NOT NULL,
  UNIQUE(a,b), CHECK(a < b)) STRICT;
CREATE TABLE IF NOT EXISTS blocks(
  uid TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id TEXT NOT NULL UNIQUE, created_at INTEGER NOT NULL, PRIMARY KEY(uid,target)) STRICT;
```

Tambahkan kolom `friend_code` di `users` dengan cara migrasi yang sama seperti kolom `google`. Beri indeks unik pada `friend_code`, dan indeks biasa pada `friends(b)` serta `blocks(target)`. Kode dibuat acak 12 huruf saat pertama dibutuhkan.

### Aturan

- Pertemanan selalu butuh persetujuan. Bila dua orang saling meminta, langsung berteman.
- Dari party, klien hanya mengirim `id` anggota ruang. Server yang mencocokkannya dengan akun.
- Link teman `/friend/<kode>` menampilkan nama dan siluet pemiliknya, lalu tombol `Tambah teman`. Pengunjung yang belum masuk diarahkan masuk dulu. Pemilik bisa mengganti kodenya, dan link lama langsung mati.
- Tidak ada pencarian lewat email atau nama.
- Batas: 200 teman, 50 permintaan terkirim yang belum dijawab, 20 permintaan per jam.
- Menolak permintaan tidak memberi tahu pengirimnya. Barisnya disembunyikan (`hidden`), bukan dihapus.
- Memblokir menghapus pertemanan. Bila pemblokir sedang memandu party, orang itu langsung dikeluarkan. Yang diblokir tidak bisa meminta, mengundang, atau masuk ke party yang sedang dipandu pemblokir. Baginya permintaan terlihat terkirim seperti biasa.
- Status yang terlihat teman hanya `Online`, `Sedang di party`, atau `Offline`. Judul tontonan tidak ditampilkan.

### API

| Alamat | Isi |
| --- | --- |
| `GET /api/teman` | Teman, permintaan masuk dan keluar, blokir, kode link |
| `POST /api/teman` | `{ aksi, id }` dengan aksi `terima`, `tolak`, `batal`, `hapus`, `blokir`, `buka-blokir` |
| `GET /api/teman/link/<kode>` | Nama dan siluet pemilik link |
| `POST /api/kabar` | `{ abaikan }` menutup undangan |
| `POST /api/teman/link` | `{ kode }` meminta berteman, atau `{ ganti: true }` mengganti kode sendiri |
| `GET /api/kabar` | Undangan aktif dan jumlah permintaan |

Semua `POST` tetap memeriksa asal permintaan. `id` di sini adalah id hubungan, bukan id akun.

### Halaman `/friends`

Wajib masuk. Tambahkan "Teman" di navigasi, dengan angka bila ada permintaan. Di layar kecil, link ini juga ada di halaman akun. Urutannya:

1. **Permintaan**, hanya tampil bila ada.
2. **Temanmu**, yang online lebih dulu. Setiap baris berisi siluet, nama, status, dan menu Remove serta Block.
3. **Link pertemananmu**, dengan `Salin link` dan `Ganti link`.
4. **Diblokir**, hanya tampil bila ada.

Bila kosong: "Belum ada teman. Kirim link pertemananmu, atau tambahkan orang saat sedang nonton bareng." Remove dan Block meminta konfirmasi yang menyebut nama orangnya.

## 4. Undangan langsung

Pakai alamat `/ws` yang sudah ada. Halaman Sebelahan yang terbuka mengirim `{ t: 'hadir' }` dan tidak menempati kursi party.

| Pesan | Arah | Arti |
| --- | --- | --- |
| `hadir` | klien ke server | Terima kabar untuk akun ini |
| `teman` | klien ke server | `{ to, aksi }` dari menu foto, `to` adalah id anggota |
| `hubungan` | server ke klien | Hubungan penerima dengan tiap anggota, dikirim terpisah per orang |
| `daftar-teman` | klien ke server | Meminta daftar teman untuk lembar undangan |
| `undang` | klien ke server | `{ id }`, id pertemanan, dijawab `diundang` |
| `kabar` | server ke klien | Undangan baru, permintaan baru, atau status teman berubah |

- Hanya teman yang bisa diundang, dan hanya oleh orang yang sedang berada di party itu.
- Undangan disimpan di memori, hilang saat party berakhir, dan paling banyak satu per orang per party. Mengirim ulang boleh setelah 60 detik.
- Pemberitahuan di web: "{name} mengajakmu nonton {title}", dengan tombol `Ikut` dan `Nanti saja`. Tampil di pojok kanan bawah, tidak mengambil fokus, dan dibacakan lewat `role="status"`.
- `Ikut` membuka `/join/<id>`, bukan langsung filmnya, supaya alur masuk akun tetap sama.
- Saat offline, status baru berubah setelah 10 detik tanpa sambungan, supaya perpindahan halaman tidak berkedip.

## 5. Mutu

- Tata letak mengikuti kisi yang ada: jarak 16 px, sudut 20 px, rata kiri, tidak ada area kosong atau isi terpotong pada 390 sampai 1920 px.
- Semua bisa dipakai dengan keyboard. Kontras teks minimal 4,5:1. Hormati `prefers-reduced-motion`.
- Setiap aksi punya keadaan memuat, berhasil, kosong, dan gagal. Pesan gagal menjelaskan langkah berikutnya.
- Nama orang dan obrolan ditandai `translate="no"`.
- Perbarui halaman privasi: daftar teman, permintaan, blokir, dan status online.

## Uji wajib

**Unit**
- Party dari layanan saja, judul yang menyusul, dan hitung mundur.
- Pertemanan: minta, saling meminta, terima, tolak, batal, hapus, blokir, batas jumlah, dan hapus akun.
- `uid` dan email orang lain tidak pernah ada di jawaban API maupun pesan soket.
- Pengurai emotikon: kode dikenal, kode asing, dan teks berisi HTML.

**Dua browser dengan situs layanan tiruan**
- `/start` → layanan → ruang party jadi. Uji kedelapan layanan.
- Satu klik membuka film dan panel melayang; chat dan kamera tetap jalan di sana.
- Hitung mundur dan waktu party sama di kedua browser.
- Tamu ditambahkan sebagai teman, diundang ke party kedua, dan bergabung dari pemberitahuan.
- Chat, emotikon, kamera, dan mikrofon berjalan dua arah.
- Semua uji lama tetap lulus.

## Definisi selesai

Pengguna baru bisa membuka `/start`, memilih layanan, dan langsung punya ruang party tanpa memasang apa pun. Temannya bergabung lewat link atau undangan, lalu keduanya menonton di detik yang sama sambil mengobrol. Laporkan hasil uji apa adanya, dan sebutkan apa yang belum dicoba dengan akun layanan asli.
