#!/bin/bash
# Builds cadence.app, the whole game in one file that plays without a connection.
#   npm run app                 into build/
#   npm run app -- /Applications
set -euo pipefail
cd "$(dirname "$0")/../.."
target="${1:-build}"
stage="$(mktemp -d)"
trap 'rm -rf "$stage"' EXIT
app="$stage/cadence.app"

npx vite build --logLevel warn
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources" "$stage/icon.iconset"
cp -R dist "$app/Contents/Resources/game"
cp LICENSE CREDITS.md "$app/Contents/Resources/"
for size in 16 32 128 256; do
  sips -z $size $size public/icon-512.png --out "$stage/icon.iconset/icon_${size}x${size}.png" > /dev/null
  sips -z $((size * 2)) $((size * 2)) public/icon-512.png --out "$stage/icon.iconset/icon_${size}x${size}@2x.png" > /dev/null
done
iconutil -c icns "$stage/icon.iconset" -o "$app/Contents/Resources/icon.icns"
cat > "$app/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleName</key><string>cadence.</string>
<key>CFBundleDisplayName</key><string>cadence.</string>
<key>CFBundleIdentifier</key><string>app.cadence.game</string>
<key>CFBundleExecutable</key><string>cadence</string>
<key>CFBundleIconFile</key><string>icon</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>$(node -p "require('./package.json').version")</string>
<key>LSMinimumSystemVersion</key><string>14.0</string>
<key>LSApplicationCategoryType</key><string>public.app-category.music-games</string>
<key>NSHighResolutionCapable</key><true/>
</dict></plist>
PLIST
xcrun swiftc -O -swift-version 5 -target "$(uname -m)-apple-macos14.0" "${CADENCE_MAIN:-tools/mac/main.swift}" -o "$app/Contents/MacOS/cadence"
codesign --force --sign - "$app"
mkdir -p "$target"
if [ -e "$target/cadence.app" ]; then
  # Scores live outside the app, so only the program itself needs keeping.
  kept="${CADENCE_BACKUPS:-$HOME/Library/Application Support/cadence/previous}"
  mkdir -p "$kept"
  previous="$kept/cadence $(date +%Y-%m-%d\ %H.%M.%S).app"
  mv "$target/cadence.app" "$previous"
  echo "previous version kept at $previous"
fi
mv "$app" "$target/"
echo "$target/cadence.app"
