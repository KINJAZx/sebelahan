#!/usr/bin/env bash
# Pemasang cepat Ekstensi Safari Sebelahan untuk macOS (tanpa Xcode, tanpa sudo).
# Jalankan di Terminal bawaan Mac:
#   curl -fsSL https://sebelahan.com/install-safari.sh | bash
set -euo pipefail

if [ "$(uname -s)" != "Darwin" ]; then
  echo "Pemasang ini khusus untuk Safari di macOS."
  exit 1
fi

PRIMARY_URL="https://sebelahan.com/download/sebelahan-safari.zip"
MIRROR_URL="https://raw.githubusercontent.com/KINJAZx/sebelahan/main/web/download/sebelahan-safari.zip"
TMP="$(mktemp -d)"
ZIP="$TMP/sebelahan-safari.zip"
trap 'rm -rf "$TMP"' EXIT

download_zip() {
  local src="$1"
  rm -f "$ZIP"
  curl -fsSL --retry 2 --retry-delay 1 "$src" -o "$ZIP" 2>/dev/null || return 1
  unzip -tq "$ZIP" >/dev/null 2>&1 || return 1
}

echo "1/3 Mengunduh Ekstensi Safari Sebelahan..."
if ! download_zip "$PRIMARY_URL"; then
  echo "    Mencoba server cadangan..."
  if ! download_zip "$MIRROR_URL"; then
    echo "Gagal mengunduh paket ekstensi. Periksa koneksi internetmu, atau unduh manual di https://sebelahan.com/extension"
    exit 1
  fi
fi

echo "2/3 Memasang ke folder Applications..."
ditto -x -k "$ZIP" "$TMP/out"
if [ ! -d "$TMP/out/Sebelahan.app" ]; then
  echo "Paket tidak lengkap. Coba jalankan ulang perintah ini."
  exit 1
fi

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
