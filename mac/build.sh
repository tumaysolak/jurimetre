#!/bin/bash
# Jürimetre.app derler: ./mac/build.sh  ->  mac/build/Jürimetre.app ve mac/build/Jurimetre-mac.zip
set -euo pipefail
cd "$(dirname "$0")"
B=build; APP="$B/Jürimetre.app"
rm -rf "$B"; mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources" "$B/icon.iconset"
swiftc -O -o "$APP/Contents/MacOS/Jurimetre" main.swift -framework Cocoa -framework WebKit
swiftc -o "$B/icon" icon.swift -framework Cocoa
"$B/icon" "$B/icon1024.png"
for s in 16 32 128 256 512; do
  sips -z $s $s "$B/icon1024.png" --out "$B/icon.iconset/icon_${s}x${s}.png" >/dev/null
  sips -z $((s*2)) $((s*2)) "$B/icon1024.png" --out "$B/icon.iconset/icon_${s}x${s}@2x.png" >/dev/null
done
iconutil -c icns "$B/icon.iconset" -o "$APP/Contents/Resources/AppIcon.icns"
cat > "$APP/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleName</key><string>Jürimetre</string>
<key>CFBundleDisplayName</key><string>Jürimetre</string>
<key>CFBundleIdentifier</key><string>app.jurimetre.mac</string>
<key>CFBundleVersion</key><string>1</string>
<key>CFBundleShortVersionString</key><string>1.0.0</string>
<key>CFBundleExecutable</key><string>Jurimetre</string>
<key>CFBundleIconFile</key><string>AppIcon</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>LSMinimumSystemVersion</key><string>12.3</string>
<key>LSApplicationCategoryType</key><string>public.app-category.productivity</string>
<key>NSHighResolutionCapable</key><true/>
<key>NSHumanReadableCopyright</key><string>MIT lisanslı açık kaynak</string>
</dict></plist>
PLIST
codesign --force --deep -s - "$APP"
(cd "$B" && ditto -c -k --keepParent "Jürimetre.app" Jurimetre-mac.zip)
echo "Hazır: $APP"
