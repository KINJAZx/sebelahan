#!/usr/bin/env bash
# Membangun aplikasi Safari Web Extension Universal (Apple Silicon + Intel) memakai Command Line Tools saja (tanpa perlu Xcode.app).
# Hasil:
#   1. dist/sebelahan-safari/Sebelahan.app   -> siap dipasang langsung ke /Applications
#   2. web/download/sebelahan-safari.zip     -> paket siap unduh di https://sebelahan.com/extension
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
node "$ROOT/scripts/build-extension.js"

if ! command -v swiftc >/dev/null 2>&1; then
  echo "swiftc belum tersedia. Pasang Command Line Tools dengan: xcode-select --install"
  exit 1
fi

SDK="$(xcrun --show-sdk-path)"
SAFARI_SRC="$ROOT/extension/safari"
WEB_EXT="$ROOT/dist/sebelahan-extension-store"
OUT="$ROOT/dist/sebelahan-safari"
APP="$OUT/Sebelahan.app"
APPEX="$APP/Contents/PlugIns/Sebelahan Extension.appex"
TMP="$OUT/.tmp"
ZIP_OUT="$ROOT/web/download/sebelahan-safari.zip"
VERSION="$(node -e "console.log(JSON.parse(require('fs').readFileSync('$WEB_EXT/manifest.json','utf8')).version)")"

rm -rf "$OUT"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources" \
         "$APPEX/Contents/MacOS" "$APPEX/Contents/Resources" \
         "$TMP/AppIcon.iconset"

# 1. Buat AppIcon.icns tajam dari ikon ekstensi
ICON_256="$WEB_EXT/icons/icon-256.png"
for s in 16 32 128 256; do
  sips -z "$s" "$s" "$ICON_256" --out "$TMP/AppIcon.iconset/icon_${s}x${s}.png" >/dev/null
  s2=$((s * 2))
  sips -z "$s2" "$s2" "$ICON_256" --out "$TMP/AppIcon.iconset/icon_${s}x${s}@2x.png" >/dev/null
done
iconutil -c icns "$TMP/AppIcon.iconset" -o "$APP/Contents/Resources/AppIcon.icns"
cp "$APP/Contents/Resources/AppIcon.icns" "$APPEX/Contents/Resources/AppIcon.icns"

# 2. Kompilasi Host App Universal (arm64 + x86_64, macOS 13+)
swiftc -O -sdk "$SDK" -target arm64-apple-macosx13.0 \
  "$SAFARI_SRC/HostApp.swift" -framework AppKit -framework SafariServices \
  -o "$TMP/Sebelahan-arm64"
swiftc -O -sdk "$SDK" -target x86_64-apple-macosx13.0 \
  "$SAFARI_SRC/HostApp.swift" -framework AppKit -framework SafariServices \
  -o "$TMP/Sebelahan-x86_64"
lipo -create "$TMP/Sebelahan-arm64" "$TMP/Sebelahan-x86_64" -output "$APP/Contents/MacOS/Sebelahan"

# 3. Kompilasi App Extension (.appex) Universal memakai entry point _NSExtensionMain
swiftc -O -parse-as-library -application-extension -sdk "$SDK" -target arm64-apple-macosx13.0 \
  "$SAFARI_SRC/SafariWebExtensionHandler.swift" -framework Foundation -framework SafariServices \
  -Xlinker -e -Xlinker _NSExtensionMain \
  -o "$TMP/Ext-arm64"
swiftc -O -parse-as-library -application-extension -sdk "$SDK" -target x86_64-apple-macosx13.0 \
  "$SAFARI_SRC/SafariWebExtensionHandler.swift" -framework Foundation -framework SafariServices \
  -Xlinker -e -Xlinker _NSExtensionMain \
  -o "$TMP/Ext-x86_64"
lipo -create "$TMP/Ext-arm64" "$TMP/Ext-x86_64" -output "$APPEX/Contents/MacOS/Sebelahan Extension"

# 4. Salin berkas ekstensi Web MV3 & sesuaikan manifest agar optimal di semua versi Safari (15.4–27+)
cp -R "$WEB_EXT/." "$APPEX/Contents/Resources/"
node -e "
const fs = require('fs'), p = '$APPEX/Contents/Resources/manifest.json';
const m = JSON.parse(fs.readFileSync(p, 'utf8'));
m.background = { scripts: ['background.js'], persistent: false };
if (Array.isArray(m.web_accessible_resources)) {
  for (const r of m.web_accessible_resources) {
    r.resources = [
      'sidebar/sidebar.html', 'sidebar/sidebar.css', 'sidebar/sidebar.js',
      'bridge/netflix-main.js',
      'icons/icon-16.png', 'icons/icon-32.png', 'icons/icon-48.png', 'icons/icon-128.png', 'icons/icon-256.png'
    ];
  }
}
fs.writeFileSync(p, JSON.stringify(m, null, 2) + '\n');
"

# 5. Tulis Info.plist untuk Host App & App Extension
cat > "$APP/Contents/Info.plist" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDevelopmentRegion</key>
  <string>id</string>
  <key>CFBundleDisplayName</key>
  <string>Sebelahan</string>
  <key>CFBundleExecutable</key>
  <string>Sebelahan</string>
  <key>CFBundleIconFile</key>
  <string>AppIcon</string>
  <key>CFBundleIdentifier</key>
  <string>com.sebelahan.safari</string>
  <key>CFBundleInfoDictionaryVersion</key>
  <string>6.0</string>
  <key>CFBundleName</key>
  <string>Sebelahan</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>CFBundleShortVersionString</key>
  <string>${VERSION}</string>
  <key>CFBundleSupportedPlatforms</key>
  <array>
    <string>MacOSX</string>
  </array>
  <key>CFBundleVersion</key>
  <string>1</string>
  <key>LSApplicationCategoryType</key>
  <string>public.app-category.entertainment</string>
  <key>LSMinimumSystemVersion</key>
  <string>13.0</string>
  <key>NSHighResolutionCapable</key>
  <true/>
  <key>NSPrincipalClass</key>
  <string>NSApplication</string>
</dict>
</plist>
EOF

cat > "$APPEX/Contents/Info.plist" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDevelopmentRegion</key>
  <string>id</string>
  <key>CFBundleDisplayName</key>
  <string>Sebelahan — Nonton Bareng</string>
  <key>CFBundleExecutable</key>
  <string>Sebelahan Extension</string>
  <key>CFBundleIconFile</key>
  <string>AppIcon</string>
  <key>CFBundleIdentifier</key>
  <string>com.sebelahan.safari.extension</string>
  <key>CFBundleInfoDictionaryVersion</key>
  <string>6.0</string>
  <key>CFBundleName</key>
  <string>Sebelahan Extension</string>
  <key>CFBundlePackageType</key>
  <string>XPC!</string>
  <key>CFBundleShortVersionString</key>
  <string>${VERSION}</string>
  <key>CFBundleSupportedPlatforms</key>
  <array>
    <string>MacOSX</string>
  </array>
  <key>CFBundleVersion</key>
  <string>1</string>
  <key>LSMinimumSystemVersion</key>
  <string>13.0</string>
  <key>NSExtension</key>
  <dict>
    <key>NSExtensionPointIdentifier</key>
    <string>com.apple.Safari.web-extension</string>
    <key>NSExtensionPrincipalClass</key>
    <string>SafariWebExtensionHandler</string>
  </dict>
</dict>
</plist>
EOF

# 6. Tanda tangan bundle (ad-hoc gratis secara bawaan, atau SIGN_ID="Developer ID Application: ..." bila ada)
SIGN_ID="${SIGN_ID:--}"
codesign --force --sign "$SIGN_ID" --entitlements "$SAFARI_SRC/Extension.entitlements" "$APPEX"
codesign --force --sign "$SIGN_ID" --entitlements "$SAFARI_SRC/App.entitlements" "$APP"
codesign --verify --deep --strict "$APP"

rm -rf "$TMP"

# 7. Kemas sebagai ZIP siap unduh untuk pengguna macOS di https://sebelahan.com/extension
mkdir -p "$(dirname "$ZIP_OUT")"
rm -f "$ZIP_OUT"
ditto -c -k --sequesterRsrc --keepParent "$APP" "$ZIP_OUT"

echo "Aplikasi Safari Web Extension siap: $APP"
echo "Paket unduhan Safari (.zip): $ZIP_OUT ($(du -h "$ZIP_OUT" | awk '{print $1}'))"
