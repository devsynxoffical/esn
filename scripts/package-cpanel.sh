#!/usr/bin/env bash
# Builds the website and creates dist/esn-cpanel.zip, ready to upload to cPanel.
# Usage: npm run package:cpanel
set -euo pipefail
cd "$(dirname "$0")/.."

rm -rf dist
BUILD_STANDALONE=1 npx next build

OUT=dist/esn-cpanel
rm -rf "$OUT" dist/esn-cpanel.zip
mkdir -p "$OUT/standalone"

# compiled server + only the node_modules it needs
cp -a .next/standalone/. "$OUT/standalone/"
# static assets and public files (not included in standalone by Next.js)
mkdir -p "$OUT/standalone/.next"
cp -a .next/static "$OUT/standalone/.next/static"
cp -a public "$OUT/standalone/public"
# never ship local secrets or dev files
rm -rf "$OUT/standalone/.env" "$OUT/standalone/.env."* "$OUT/standalone/package-lock.json" "$OUT/standalone/src" "$OUT/standalone/scripts"

cp deploy/cpanel/app.js "$OUT/app.js"
cp deploy/cpanel/.env.example "$OUT/.env.example"
cp deploy/cpanel/README.txt "$OUT/README.txt"
mkdir -p "$OUT/uploads"
touch "$OUT/uploads/.keep"

(cd dist && zip -qr esn-cpanel.zip esn-cpanel)
echo "Created dist/esn-cpanel.zip ($(du -h dist/esn-cpanel.zip | cut -f1))"
