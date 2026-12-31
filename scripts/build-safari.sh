#!/usr/bin/env bash
# Mengonversi paket Ekstensi MV3 Sebelahan menjadi aplikasi Safari Web Extension (macOS & iOS) lewat Xcode.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
node "$ROOT/scripts/build-extension.js"

if ! xcrun --find safari-web-extension-converter >/dev/null 2>&1; then
  echo "Xcode belum terpasang di Mac ini (hanya Command Line Tools yang terdeteksi)."
  echo "Pasang Xcode dari Mac App Store, lalu jalankan ulang: npm run build:safari"
  exit 1
fi

OUT="$ROOT/dist/sebelahan-safari"
rm -rf "$OUT"
xcrun safari-web-extension-converter "$ROOT/dist/sebelahan-extension-store" \
  --project-location "$OUT" \
  --app-name "Sebelahan" \
  --bundle-identifier "com.sebelahan.extension" \
  --swift \
  --no-open \
  --force

echo "Proyek Safari Web Extension siap di: $OUT/Sebelahan"
echo "Buka $OUT/Sebelahan/Sebelahan.xcodeproj di Xcode lalu klik Run, kemudian aktifkan di Safari -> Settings -> Extensions."
