#!/usr/bin/env bash
# 重新编译 CrucixMenu.app + Launchpad 启动器，并生成/安装图标。
# 修改 Swift 源码或 SVG 图标后运行本脚本。
set -euo pipefail

BASE="$(cd "$(dirname "$0")" && pwd)"
APP="$BASE/CrucixMenu.app"
SRC="$BASE/CrucixMenu.swift"
ASSETS="$BASE/assets"
SVG="$ASSETS/CrucixMenuIcon.svg"
ICONSET="$ASSETS/CrucixMenu.iconset"
ICNS="$ASSETS/CrucixMenu.icns"
LINK="/Applications/CrucixMenu.app"
LAUNCHER="/Applications/Crucix 菜单栏.app"
LAUNCHER_SRC="$BASE/Launcher.swift"
LSREGISTER="/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister"

echo "[1/5] 生成 .icns 图标"
command -v rsvg-convert >/dev/null 2>&1 || { echo "缺少 rsvg-convert，无法生成图标" >&2; exit 1; }
[ -f "$SVG" ] || { echo "找不到图标源文件：$SVG" >&2; exit 1; }
rm -rf "$ICONSET"
mkdir -p "$ICONSET" "$ASSETS"
while IFS=: read -r px name; do
  [ -z "$px" ] && continue
  rsvg-convert -w "$px" -h "$px" "$SVG" -o "$ICONSET/${name}.png"
done <<'SIZES'
16:icon_16x16
32:icon_16x16@2x
32:icon_32x32
64:icon_32x32@2x
128:icon_128x128
256:icon_128x128@2x
256:icon_256x256
512:icon_256x256@2x
512:icon_512x512
1024:icon_512x512@2x
SIZES
iconutil -c icns "$ICONSET" -o "$ICNS"

echo "[2/5] 清理并编译真实菜单栏应用"
rm -rf "$APP"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"
swiftc -O -target arm64-apple-macosx13.0 "$SRC" -o "$APP/Contents/MacOS/CrucixMenu"
cp "$ICNS" "$APP/Contents/Resources/CrucixMenu.icns"

echo "[3/5] 写入真实应用 Info.plist（v1.1.6 / build 8）"
cat > "$APP/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>CFBundleDevelopmentRegion</key><string>zh_CN</string>
    <key>CFBundleExecutable</key><string>CrucixMenu</string>
    <key>CFBundleIconFile</key><string>CrucixMenu.icns</string>
    <key>CFBundleIdentifier</key><string>cn.crucix.menu</string>
    <key>CFBundleName</key><string>CrucixMenu</string>
    <key>CFBundleDisplayName</key><string>Crucix 菜单栏</string>
    <key>CFBundlePackageType</key><string>APPL</string>
    <key>CFBundleShortVersionString</key><string>1.1.6</string>
    <key>CFBundleVersion</key><string>8</string>
    <key>LSMinimumSystemVersion</key><string>13.0</string>
    <key>LSUIElement</key><true/>
    <key>NSHighResolutionCapable</key><true/>
</dict>
</plist>
PLIST
plutil -lint "$APP/Contents/Info.plist"

echo "[4/5] 安装 /Applications 符号链接与 Launchpad 启动器"
if [ -L "$LINK" ] || [ -e "$LINK" ]; then
  rm -f "$LINK"
fi
ln -s "$APP" "$LINK"

rm -rf "$LAUNCHER"
mkdir -p "$LAUNCHER/Contents/MacOS" "$LAUNCHER/Contents/Resources"
swiftc -O -target arm64-apple-macosx13.0 "$LAUNCHER_SRC" -o "$LAUNCHER/Contents/MacOS/CrucixLauncher"
cp "$ICNS" "$LAUNCHER/Contents/Resources/CrucixMenu.icns"
cat > "$LAUNCHER/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>CFBundleDevelopmentRegion</key><string>zh_CN</string>
    <key>CFBundleExecutable</key><string>CrucixLauncher</string>
    <key>CFBundleIconFile</key><string>CrucixMenu.icns</string>
    <key>CFBundleIdentifier</key><string>cn.crucix.menu.launcher</string>
    <key>CFBundleName</key><string>Crucix 菜单栏</string>
    <key>CFBundleDisplayName</key><string>Crucix 菜单栏</string>
    <key>CFBundlePackageType</key><string>APPL</string>
    <key>CFBundleShortVersionString</key><string>1.1.6</string>
    <key>CFBundleVersion</key><string>8</string>
    <key>LSMinimumSystemVersion</key><string>13.0</string>
    <key>NSHighResolutionCapable</key><true/>
</dict>
</plist>
PLIST
plutil -lint "$LAUNCHER/Contents/Info.plist"

echo "[5/5] 注册到 LaunchServices"
"$LSREGISTER" -f "$APP" "$LAUNCHER" >/dev/null 2>&1 || true

echo ""
echo "构建完成："
echo "  真实菜单栏应用：$APP"
echo "  Applications 链接：$LINK"
echo "  启动台启动器：$LAUNCHER"
echo "  图标：$ICNS"
echo "启动菜单栏：open \"$LAUNCHER\""
