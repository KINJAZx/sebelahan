#!/usr/bin/env bash
# Pemasang cepat Ekstensi Safari Sebelahan untuk macOS (tanpa Xcode, tanpa sudo).
# Jalankan di Terminal bawaan Mac:
#   curl -fsSL https://sebelahan.com/install-safari.sh | bash
set -euo pipefail

if [ "$(uname -s)" != "Darwin" ]; then
  echo "Pemasang ini khusus untuk Safari di macOS."
  exit 1
fi

URL="https://sebelahan.com/download/sebelahan-safari.zip"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

echo "1/3 Mengunduh Ekstensi Safari Sebelahan..."
curl -fsSL "$URL" -o "$TMP/sebelahan-safari.zip"

echo "2/3 Memasang ke folder Applications..."
ditto -x -k "$TMP/sebelahan-safari.zip" "$TMP/out"

if [ -w "/Applications" ]; then
  DEST="/Applications/Sebelahan.app"
else
  mkdir -p "$HOME/Applications"
  DEST="$HOME/Applications/Sebelahan.app"
fi

osascript -e 'tell application "Sebelahan" to quit' >/dev/null 2>&1 || true
sleep 0.3
rm -rf "$DEST"
mv "$TMP/out/Sebelahan.app" "$DEST"

echo "3/3 Mendaftarkan ekstensi ke Safari..."
LSREG="/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister"
if [ -x "$LSREG" ]; then
  "$LSREG" -f -R "$DEST" >/dev/null 2>&1 || true
fi
if command -v pluginkit >/dev/null 2>&1; then
  pluginkit -a "$DEST/Contents/PlugIns/Sebelahan Extension.appex" >/dev/null 2>&1 || true
fi

open "$DEST"

cat <<'EOF'

Selesai terpasang!
Tinggal 2 klik di jendela Sebelahan yang baru terbuka:
  1. Klik "Buka Pengaturan Ekstensi Safari"
  2. Centang "Sebelahan — Nonton Bareng" lalu pilih "Always Allow on Every Website"
     (Jika belum muncul di daftar karena versi gratis tanpa biaya Apple:
      buka tab Advanced -> centang "Show features for web developers" ->
      klik menu atas Develop -> Allow Unsigned Extensions.)
EOF
