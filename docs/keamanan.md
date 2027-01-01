# Panduan Keamanan & Respon Insiden — Sebelahan (`sebelahan.com`)

Dokumen operasional singkat untuk arsitektur keamanan berlapis (*defense-in-depth*) dan penanganan cepat saat terjadi lonjakan trafik atau serangan DDoS.

## 1. Lapisan Pertahanan Aktif

| Lapisan | Mekanisme | Lokasi |
| :--- | :--- | :--- |
| **Cloudflare Edge** | DDoS L3/L4/L7, WAF Custom Rules (blokir probe `.env`/`.git`/`wp-login`, kecualikan `/install-safari.sh` & `/download/*.zip`), Edge Rate Limit API, SSL/TLS Full (Strict), Transform Rule `X-Origin-Verify`. | Dashboard Cloudflare (`sebelahan.com`) |
| **Origin Verification** | Request langsung ke `*.vercel.app` tanpa header `X-Origin-Verify` yang cocok secara `timingSafeEqual` langsung ditolak `403`. Header `cf-connecting-ip` hanya dipercaya bila verifikasi origin sah. | `server/index.js` (`ORIGIN_SECRET`) |
| **Distributed Rate Limiting** | Lapis ganda: `MemoryLimiter` berbatas LRU (maks. 10.000 key, anti-OOM) + `DistributedLimiter` berbasis tabel Postgres `rate_limits` (sinkron antar-instance Vercel) dengan header `Retry-After`. | `server/security.js`, `server/index.js` |
| **Anti-CPU/RAM DoS (`scrypt`)** | Semaphore konkurensi maksimal 4 komputasi `scrypt` serentak + antrean terbatas (16), mengembalikan `503 Retry-After` saat overload. | `server/accounts.js`, `server/security.js` |
| **Proteksi Kuota TURN** | `GET /api/config` anonim hanya mengembalikan STUN. Kredensial Cloudflare TURN (TTL 1 jam, cache 30 menit) hanya diberikan ke pengguna terautentikasi dan dikirim otomatis lewat WebSocket terautentikasi. | `server/index.js`, `shared/panel/panel.js` |
| **Hardening WebSocket** | Batas 12 soket aktif per IP, batas laju upgrade, wajib header `Origin` di produksi, dan pemutusan otomatis soket anonim idle setelah 10 detik (`4008`). | `server/index.js` |
| **Header & Cookie Keamanan** | HSTS `includeSubDomains; preload`, CSP ketat + `upgrade-insecure-requests`, `X-Frame-Options: DENY`, `COOP: same-origin-allow-popups`, `CORP`, `X-Permitted-Cross-Domain-Policies: none`, cookie `__Host-sesi` (HTTPS) dengan batas 12 sesi aktif per akun. | `server/index.js`, `server/accounts.js` |
| **Database Resilience** | TLS `verify-full`, `statement_timeout: 8000ms`, query terparameterisasi 100%, pembersihan berkala `sessions`, `ext_tickets`, `rate_limits`, `kiriman`. | `server/db.js` |

## 2. Playbook Darurat Saat Terjadi Serangan DDoS Besar (1 Menit)

1. **Aktifkan Cloudflare Under Attack Mode:**
   - Buka Cloudflare Dashboard → `sebelahan.com` → **Overview** → nyalakan **Under Attack Mode** (tetap aman untuk installer Mac karena WAF Rule 1 mengecualikan `/install-safari.sh` & `/download/*.zip`).
2. **Periksa log keamanan terstruktur di Vercel:**
   ```bash
   vercel logs sebelahan.com --no-follow --since 30m | grep '\[sec\]'
   ```
   Perhatikan event: `origin_mismatch`, `rate_limited`, `ws_flood_blocked`, `ws_unauth_timeout`, `scrypt_overload`.
3. **Rotasi `ORIGIN_SECRET` jika dicurigai bocor:**
   - Buat rahasia baru (`openssl rand -hex 32`), perbarui di Cloudflare Transform Rule terlebih dahulu, lalu perbarui `ORIGIN_SECRET` di Vercel (`vercel env add ORIGIN_SECRET production`) dan redeploy.
4. **Rotasi `CF_TURN_API_TOKEN` jika kuota TURN melonjak tak wajar:**
   - Buat TURN app baru di Cloudflare Dashboard → **Realtime → TURN Server**, perbarui `CF_TURN_KEY_ID` & `CF_TURN_API_TOKEN` di Vercel, redeploy, lalu hapus TURN app lama.
