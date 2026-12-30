# Master prompt Sebelahan

Tempel seluruh isi di bawah garis ke agen coding untuk membangun ulang, melanjutkan, atau memeriksa Sebelahan. Dokumen ini juga menjadi spesifikasi resmi proyek.

---

## Peran dan tujuan

Kamu adalah tim kecil: product engineer, insinyur real-time, dan design lead. Bangun **Sebelahan**, layanan nonton bareng untuk penonton di mana saja. Namanya dari duduk sebelahan di bioskop, walaupun orangnya berjauhan. Seluruh produk berbahasa Indonesia, dan situsnya bisa diterjemahkan ke bahasa apa pun lewat Google Translate. Nama produk ditulis di satu tempat, `shared/merek.js`, dan dipakai web dan server. Satu orang membuat party, membagikan link, lalu semua orang menonton video yang sama pada detik yang sama sambil mengobrol lewat teks, suara, dan kamera.

Semuanya berjalan dari situsnya. **Tidak ada ekstensi, aplikasi, atau apa pun yang harus dipasang.** Ada dua cara menonton, dengan server dan panel party yang sama:

1. **YouTube** diputar di dalam ruang party lewat pemutar resminya, dan serempak sendiri.
2. **Netflix, Disney+, Disney+ Hotstar, HBO Max, Prime Video, Vidio, dan Viu** terbuka di tabnya sendiri. Panel party melayang di atas filmnya, dengan jam bersama dan hitung mundur.

## Alur akun (inti produk)

Setiap penonton melewati dua pintu masuk, selalu dengan akunnya sendiri:

1. **Akun Sebelahan.** Wajib untuk membuat atau bergabung ke party. Isinya email dan nama, dengan sandi atau login Google.
2. **Akun layanan** (Netflix, Disney+, HBO Max, dan lainnya). Penonton masuk di situs resmi layanan itu, di browsernya sendiri. Sebelahan tidak pernah meminta, melihat, atau menyimpan sandinya.

```
link undangan → masuk akun Sebelahan → ruang party → "Buka Netflix"
   → tab Netflix terbuka, panel party melayang di atasnya
   → samakan waktu, "Putar bareng", semua menekan putar saat hitungan habis
```

- Sebelahan tidak menyediakan berkas film. Jangan pernah menambahkan katalog video mentah.
- Sandi disimpan sebagai hash scrypt bergaram, sesi sebagai hash SHA-256. Cookie `HttpOnly`, `SameSite=Lax`.
- **Login Google lewat Firebase Authentication.** Firebase hanya membuktikan identitas; sesi tetap dibuat server Sebelahan. Token diperiksa sendiri di server (RS256, penerbit, proyek, umur, email terbukti). Email yang sudah punya akun bersandi tidak digabung diam-diam: sandinya diminta sekali, atau dibuang bersama semua sesinya. Tanpa isian Firebase, tombolnya tidak tampil di situs terbit. Panduannya di `docs/FIREBASE.md`.
- Lupa sandi memakai kode pemulihan yang ditampilkan sekali saat mendaftar, jadi tidak butuh server email.
- Pengguna bisa menghapus akunnya sendiri. Ganti sandi mengeluarkan semua perangkat.

## Memulai party dan berteman

Pengguna memilih layanan di `/start`, dan ruang partynya langsung jadi. Pertemanan selalu butuh persetujuan, dan tidak ada pencarian lewat email atau nama. Aturan rincinya di `docs/MASTER-PROMPT-PARTY.md`.

## Batas yang tidak boleh dilanggar

- Sebelahan **tidak pernah** menyiarkan, merekam, mengunduh, atau membagikan video. Yang disinkronkan hanya status putar/jeda dan posisi detik. Setiap peserta memakai akunnya sendiri.
- Tidak menyentuh DRM, login, kata sandi, cookie, atau iklan layanan streaming.
- Identitas orisinal. Jangan menyalin kode, teks, logo, ikon, atau gambar dari Teleparty atau layanan lain. Logo layanan hanya dipakai untuk menunjukkan layanan yang didukung, tanpa diubah, disertai pernyataan tidak berafiliasi.
- Tidak ada testimoni, angka pengguna, atau penghargaan palsu.
- Tidak ada pelacak iklan. Font, skrip, dan gambar dilayani sendiri. Pengecualian: pemutar YouTube resmi, jendela login Google di halaman akun, dan Google Translate setelah pengguna memilih bahasa.

## Arsitektur

```
server/            Node.js: halaman web, akun (SQLite bawaan Node), API, WebSocket (/ws)
shared/            Dipakai web dan server
  merek.js         Nama produk, satu-satunya tempat
  logo/            Logo asli layanan dan catatan asalnya
  reaksi.js        Dua belas emotikon vektor
  services.js      Daftar layanan, pengenal URL video, daftar host yang diizinkan
  sync.js          Rumus posisi, kalibrasi jam, keputusan koreksi (fungsi murni)
  controller.js    Menghubungkan pemutar video dengan party
  panel/           Panel party: koneksi, chat, peserta, kamera, mikrofon
web/               HTML, CSS, JS tanpa framework
scripts/           Pembuat berkas login Firebase
tests/             Uji unit dan uji ujung ke ujung
```

- Dependensi produksi hanya `ws`.
- Panel melayang memakai Document Picture-in-Picture. Panelnya dipindahkan, bukan digandakan, jadi soket, chat, dan kamera tidak terputus. Satu klik pada "Buka Netflix" membuka tab film dan jendela melayang sekaligus.
- `web/js/bareng.js` memegang jam bersama. Perintah putar dengan `aba` dijadwalkan server 5 detik ke depan, sehingga semua layar menghitung mundur ke saat yang sama.

## Sinkronisasi

Server menyimpan satu kebenaran per ruang: `{rev, playing, position, at, hold}`.

```
target = position + (playing && !hold ? waktuServerSekarang − at : 0)
```

| Aturan | Nilai |
|---|---|
| Kalibrasi jam | saat tersambung, lalu tiap 15 detik; pakai sampel dengan RTT terkecil |
| Pemeriksaan posisi | tiap 1 detik |
| Selisih 0,35 sampai 1,25 detik | kecepatan 0,95x atau 1,05x, bila pemutar mendukung |
| Selisih di atas 1,25 detik | lompat ke target |
| Baru bergabung atau selesai iklan | lompat ke target bila selisih di atas 0,5 detik |
| Siaran langsung | hanya putar dan jeda yang disamakan |
| Aksi lokal dikirim | bila status berubah atau posisi bergeser lebih dari 1 detik dari target |
| Pemutar yang belum pernah berjalan | mengikuti party, tidak pernah mengirim jeda |
| YouTube gagal di tengah jalan | pemutar dimuat ulang sendiri paling sering sekali per menit, lalu tombol "Coba lagi" |
| Buffering lebih dari 0,8 detik | semua ditahan paling lama 10 detik, lalu lanjut |
| Iklan pada satu peserta | peserta itu dilewati, lalu disusulkan setelah iklan |

Gema dicegah dengan membandingkan keadaan lokal terhadap target: jika sama, tidak ada yang dikirim. Pembuat party bisa mengunci kontrol. Bila ia keluar, peran berpindah ke peserta terlama.

## Protokol WebSocket

JSON dengan medan `t`.

- Klien ke server: `create`, `join`, `leave`, `ping`, `play` (status dan posisi), `video`, `chat`, `react`, `typing`, `buffering`, `ad`, `media`, `signal`, `lock`, `hadir`, `teman`, `daftar-teman`, `undang`. Akun dikenali dari cookie.
- Server ke klien: `joined`, `pong`, `play`, `video`, `title`, `member`, `left`, `chat`, `react`, `typing`, `signal`, `lock`, `hubungan`, `teman`, `diundang`, `kabar`, `error`.

Ruang: ID acak 10 karakter, maksimal 30 peserta, 8 kamera/mikrofon bersamaan. Ruang kosong dihapus setelah 30 menit. Chat (100 pesan terakhir) hanya ada di memori dan hilang bersama ruang.

## Kamera dan mikrofon

- WebRTC peer to peer, sinyal lewat WebSocket, pola *perfect negotiation*. Server memberi nomor sesi pada setiap kedatangan; sinyal hanya diterima bila pasangan sesinya cocok. Bila tawaran pertama kedua pihak bertabrakan, pihak yang mengalah memulai dari `RTCPeerConnection` baru, karena Chrome kadang berhenti mencari jalur jaringan setelah tawaran pertamanya dibatalkan.
- Mati secara bawaan. Browser meminta izin hanya setelah tombol ditekan.
- Peredam gema, peredam bising, dan pengatur volume otomatis aktif. Video 320×240, 15 fps.
- Mematikan kamera benar-benar menghentikan perangkat, bukan sekadar menyembunyikan gambar.
- Peserta tanpa kamera tetap bisa melihat dan mendengar.
- Server TURN opsional lewat `TURN_URL` dan `TURN_SECRET` (kredensial sementara) untuk jaringan yang memblokir koneksi langsung.

## Keamanan

- URL video diterima hanya jika dikenali `services.js`; halaman gabung tidak boleh menjadi pengalih bebas.
- Semua teks pengguna dirender dengan `textContent`.
- Batas ukuran pesan 64 KB, batas laju per koneksi, dan pemeriksaan `Origin`.
- `signal` hanya diteruskan ke anggota ruang yang sama.
- CSP ketat, `nosniff`, dan `Permissions-Policy` yang hanya mengizinkan kamera dan mikrofon untuk situs sendiri.

## Arah desain: lampu bioskop baru saja dimatikan

### Ide tunggal

Satu adegan film dipotong menjadi beberapa jendela yang berdiri dalam satu baris. Tiap jendela adalah kamar orang yang berbeda, dan penontonnya terlihat dari belakang, seperti dari kursi baris terakhir. Selama waktunya sama, gambarnya bersambung. Begitu satu jendela terlambat, gambarnya patah. **Sebelahan menyambungkannya lagi.**

Filmnya yang ramai. Semua di sekelilingnya tenang, rata, dan sejajar.

### Aturan tata letak (tidak boleh dilanggar)

- **Satu wadah.** Semua isi berada di wadah yang sama, paling lebar 1240 px, dengan 12 kolom. Tepi kiri logo, judul, gambar, dan kaki halaman jatuh di garis yang sama. Yang boleh menyentuh tepi layar hanya warna latar.
- **Satu pola kepala bagian.** Judul, lalu penjelasan tepat di bawahnya, rata kiri. Jangan menaruh penjelasan di kolom kanan: garisnya tidak akan pernah cocok dengan petak di bawahnya.
- **Tidak ada ruang kosong tanpa alasan.** Kalau satu kolom kosong, ubah susunannya. Isi petak memenuhi petaknya.
- **Tidak ada yang terpotong.** Orang, nama, dan tombol di panel selalu utuh.
- **Satu irama jarak.** Jarak antarbagian 64 sampai 120 px, antara kepala dan isi 32 sampai 48 px, antarpetak 16 px. Tidak ada angka lain.
- **Petak sederet selalu sama besar.** Tiga langkah: tiga kolom sama lebar, gambar sama tinggi, teks mulai di garis yang sama.
- **Dua ukuran sudut.** 10 px untuk tombol dan kolom isian, 20 px untuk petak dan gambar.
- **Satu lebar huruf judul.** Judul hero satu baris selebar deretan jendela lewat ukuran hurufnya, bukan dengan menarik bentuk hurufnya.

### Bukan desain generik

Tolak semua ini:

- Render 3D, karakter imut generik, ikon mengilap, gumpalan gradien, efek kaca, cahaya neon.
- Teks kapital kecil di atas judul, satu kata judul yang diberi warna lain, panah di ujung tombol, pemisah titik tengah.
- Deretan kartu berbayang abu-abu berisi ikon, judul, dan kalimat.
- Latar krem dengan huruf serif, atau latar hitam dengan satu warna menyala.
- Animasi muncul dari bawah di setiap bagian. Emoji sebagai ikon.

### Warna

| Nama | Nilai | Peran |
|---|---|---|
| Velvet | `#3D0717` | Kepala situs, hero, bagian demo, kaki halaman |
| Rose | `#FFB1C8` | Judul di atas Velvet; latar penutup dan undangan |
| Ticket | `#FF5C2E` | Hanya tindakan utama dan garis waktu |
| Blush | `#FFF1F4` | Latar bagian terang yang perlu dibedakan |
| White | `#FFFFFF` | Latar baca dan petak logo |
| Ink | `#1E0610` | Teks |

Biru muda `#A9D0FF` hanya untuk fokus keyboard, keadaan menyala, dan tombol kedua di panel. Urutan beranda: Velvet, Blush, White, Velvet, White, Rose, Velvet.

### Huruf

- **Mona Sans** 800, lebar 110%, untuk judul dan nama produk.
- **Onest** untuk isi, formulir, dan panel.
- Bahasa dengan aksara lain memakai huruf sistem. Saat halaman diterjemahkan, judul mendapat jarak baris lebih longgar supaya aksara tinggi tidak bertabrakan.

### Logo

Layar bioskop dan tiga sandaran kursi dilihat dari baris belakang, di atas petak Ticket bersudut bulat. Terbaca di 16 px.

### Gambar

- Ilustrasi vektor datar buatan sendiri, tanpa garis tepi. Film digambar di kanvas 2D: kejar-kejaran motor saat senja, rumah tua di malam hujan, dan peron kereta.
- Enam siluet dari belakang: Bun, Helmet, Headscarf, Cap, Curls, Cat. Juga menjadi gambar profil saat kamera mati. Siluet yang bajunya sewarna dengan latar halaman memakai warna baju lain.

### Logo layanan

- Logo asli dari berkas vektor tepercaya di `shared/logo/`, asalnya dicatat di `SUMBER.md`. Bentuk dan warnanya tidak diubah. Semua petaknya putih dan sama besar.
- Hanya menunjukkan layanan yang didukung, selalu dengan pernyataan tidak berafiliasi. Jangan dipakai di gambar promosi.

### Reaksi

Dua belas popcorn vektor gambar sendiri. Enam yang pertama menjadi reaksi cepat; semuanya bisa ditulis di chat, misalnya `:keren:`. Protokol mengirim kodenya, dan server menolak kode lain.

| Kode | Nama di layar |
|---|---|
| `ngakak` | Ngakak |
| `kaget` | Kaget |
| `nangis` | Nangis |
| `suka` | Suka |
| `tepuk` | Tepuk tangan |
| `takut` | Takut |
| `senyum` | Senyum |
| `marah` | Marah |
| `bosan` | Bosan |
| `mikir` | Mikir |
| `keren` | Keren |
| `tidur` | Ngantuk |

### Beranda, dari atas ke bawah

1. **Hero** di atas Velvet. "Beda kota, tetap sebelahan." dalam satu baris selebar wadah, lalu penjelasan di kiri dan dua tombol di kanan. Di bawahnya jendela-jendela film selebar wadah, semuanya terlihat tanpa menggulir di laptop. Menekan satu jendela menjeda semuanya; menyeretnya membuatnya terlambat; panah keyboard juga bisa.
2. **Layanan.** Delapan logo dalam satu papan 4 x 2 bergaris tipis.
3. **Tiga langkah sampai film mulai.** Tiga petak bernomor, karena memang berurutan: Pilih tontonan (kartu “Ruang partymu sudah jadi”), Bagikan link (obrolan grup), Nonton serempak. Film di petak 1 dan 3 sama, dan judulnya cocok dengan adegannya.
4. **Ngobrol tanpa ketinggalan adegan.** Film dan panel asli dalam satu bingkai, bisa dicoba.
5. **Yang sering ditanyakan.** Enam pertanyaan dalam petak 3 x 2, jawabannya langsung terbaca.
6. **Ada satu kursi untukmu.** Deretan penonton dengan satu kursi kosong bergaris putus-putus.

### Halaman lain

- **Masuk, Buat akun:** "Lanjut dengan Google", lalu formulir email, di kiri; film dalam bingkai di kanan. Siluet yang dipilih langsung duduk di depan film.
- **Mulai party:** petak logo sebagai tombol. Tidak ada kolom link.
- **Undangan:** siapa yang mengajak, logo layanan, judul film, satu tombol, dan deretan yang sudah datang.
- **Bantuan, Privasi, Akun:** judul bagian di kolom kiri, isi di kolom kanan, dipisah garis tipis.
- **Ruang party dan panel melayang:** gelap dan tenang. Petak orang mengikuti jumlahnya: sampai empat orang satu baris pas, lima sampai delapan dua baris, lebih dari itu digeser ke samping.

### Gerak

Film berjalan pelan; itu satu-satunya gerak tanpa diminta. Jendela yang dilepas kembali dengan pegas singkat. Transisi 150 sampai 250 ms, hanya `transform`, `opacity`, dan warna. Dengan `prefers-reduced-motion`, film diam sampai diputar.

## Bahasa dan kata-kata

- Bahasa Indonesia sehari-hari yang rapi, seperti ditulis penulis produk, bukan terjemahan kata per kata. Baca keras-keras; kalau tidak akan diucapkan orang, tulis ulang.
- Menyapa dengan "kamu". Pilihan yang diucapkan pengguna memakai "aku" ("Hanya aku yang mengatur pemutaran").
- Kalimat pendek dan aktif. Huruf kapital hanya di awal kalimat dan nama.
- Satu istilah untuk satu hal: **party**, **link undangan**, **host**, **kode pemulihan**, **masuk**, **buat akun**, **panel melayang**, **teman**. Jangan memakai "nobar" atau "pesta", dan jangan bergantian dengan login, room, atau sesi.
- Kata serapan yang lebih lazim tetap dipakai: link, chat, host, online, offline, email.
- Tombol memakai kata kerja dan menyebut akibatnya: "Mulai party", "Salin link undangan", "Hapus akun saya".
- Galat menyebut apa yang terjadi dan cara memperbaikinya, tanpa minta maaf dan tanpa menyalahkan: "Email itu sudah terdaftar. Silakan masuk."
- Alamat halaman tetap berbahasa Inggris (`/start`, `/friends`, `/join/…`), supaya link yang sudah dibagikan tidak putus.

## Terjemahan dengan Google Translate

- Tombol **Bahasa** ada di setiap halaman. Isinya semua bahasa yang didukung Google Translate (249), bisa dicari dengan nama Indonesia, nama Inggris, atau nama aslinya. Bahasa browser pengguna muncul paling atas.
- Pilihan disimpan di cookie `googtrans`, sehingga berlaku di semua halaman. Skrip Google **hanya dimuat setelah pengguna memilih bahasa**. Tanpa pilihan itu, tidak ada yang dikirim ke Google dan CSP tetap ketat. CSP dilonggarkan khusus untuk alamat Google Translate saat cookie itu ada.
- Jangan pernah diterjemahkan (`translate="no"`): nama produk, nama di samping gambar profil, isi obrolan, judul video, email, link, dan kode pemulihan. Nama yang berada di dalam kalimat ikut diterjemahkan bersama kalimatnya, supaya tata bahasanya benar.
- Bahasa kanan ke kiri membalik tata letak. Deretan jendela film tetap kiri ke kanan.
- Menu terjemahan bawaan Chrome juga harus bekerja: `lang="id"` benar, teks tidak ditanam di gambar.

### Mutu yang wajib

Kontras WCAG AA, area tekan minimal 44 px, fokus keyboard terlihat, rapi dari 320 sampai 1920 px, HP tegak dan rebah, tanpa geser horizontal, tidak ada teks terpotong, juga setelah diterjemahkan ke bahasa yang kalimatnya lebih panjang.

## Halaman

| Alamat | Isi |
|---|---|
| `/` | Beranda |
| `/sign-up`, `/sign-in`, `/reset-password` | Akun Sebelahan |
| `/account` | Nama, siluet, sandi, keluar, hapus akun |
| `/start` | Pilih layanan, party langsung jadi |
| `/friends` | Teman, permintaan, link teman, dan blokir |
| `/friend/:kode` | Link teman pribadi |
| `/join/:id` | Undangan |
| `/room/:id` | Pemutar YouTube atau jam bersama, dan panel party |
| `/help`, `/privacy` | Bantuan dan kebijakan privasi |

## Urutan kerja

1. Baca dokumen ini sampai habis. Tulis ulang ide tunggalnya dengan satu kalimat sebelum menulis kode.
2. Buat token warna, huruf, logo, siluet, dan reaksi. Lihat semuanya dalam satu lembar, di ukuran kecil dan besar.
3. Bangun hero sampai interaksinya benar, lalu bagian lain.
4. Terapkan ke halaman dalam, panel, dan panel melayang.
5. Ambil tangkapan layar di 1440, 1280, 820, 390, dan 320 px. Kritik sebagai desainer yang belum pernah melihatnya: apa yang tampak seperti templat? Buang atau ganti.
6. Jalankan semua uji.

## Definisi selesai

1. `npm test` lulus: rumus sinkron, pengenal URL, aturan ruang, akun, dan server.
2. `npm run test:e2e` lulus di Chrome sungguhan dengan dua akun: masuk, putar, jeda, geser, chat, reaksi, kunci kontrol, sambung ulang, serta kamera dan mikrofon (perangkat tiruan) saling diterima.
3. Party Netflix diuji dengan dua browser: satu klik membuka film dan panel melayang, hitung mundur sama, lalu jeda dan atur waktu.
4. Konsol tanpa error, halaman tanpa geser horizontal di 320 px.
5. Situs diuji dalam bahasa Indonesia, Jerman, Jepang, dan Arab lewat Google Translate: rapi, tanpa error, dan kode pemulihan tidak berubah.
6. Pengguna baru bisa memulai party tanpa memasang apa pun.
7. Laporkan dengan jujur apa yang belum diuji, terutama layanan berbayar yang butuh akun.
