#!/bin/sh
# Rasteriza os ícones (macOS: qlmanage + sips) e gera os do computador (Tauri) e do Android/iOS.
set -e
cd "$(dirname "$0")/.."
T=$(mktemp -d)
for n in icon-square icon-maskable; do qlmanage -t -s 1024 -o "$T" "public/assets/$n.svg" >/dev/null 2>&1; done
cp "$T/icon-square.svg.png" assets/icon-only.png
sips -z 512 512 "$T/icon-square.svg.png" --out public/assets/icon.png >/dev/null
sips -z 180 180 "$T/icon-square.svg.png" --out public/assets/apple-touch-icon.png >/dev/null
sips -z 512 512 "$T/icon-maskable.svg.png" --out public/assets/icon-maskable.png >/dev/null
npx tauri icon assets/icon-only.png
npx --yes @capacitor/assets generate --iconBackgroundColor '#ffffff' --splashBackgroundColor '#f8f4f5'
