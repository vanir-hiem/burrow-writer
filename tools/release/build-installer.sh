#!/usr/bin/env bash
# Builds the Windows installer for the version in package.json (GitHub Actions, or Git Bash on Windows).
#   tools/release/build-installer.sh [out-dir]   -> <out-dir>/Burrow-Writer-Setup-<version>.exe (default: dist/)
# Needs node/npm, curl, unzip and makensis (Ubuntu: apt-get install nsis; Windows: winget install NSIS.NSIS).
# UNPACKED=1 stops before the installer and leaves the ready-to-run app in <out-dir>/win-unpacked.
# ELECTRON_DIST=<folder> uses an already unpacked Windows Electron instead of downloading it.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
OUT="$(mkdir -p "${1:-$ROOT/dist}" && cd "${1:-$ROOT/dist}" && pwd)"
cd "$ROOT"
V=$(node -p "require('./package.json').version")
E=$(node -p "require('./package.json').devDependencies.electron")
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
echo "Burrow Writer $V on Electron $E"
APP="$WORK/dist/win-unpacked"; mkdir -p "$APP"

# 1. Electron for Windows x64, checked against Electron's own checksums
if [ -n "${ELECTRON_DIST:-}" ]; then cp -r "$ELECTRON_DIST/." "$APP/"; else
  ZIP="electron-v$E-win32-x64.zip"; BASE="https://github.com/electron/electron/releases/download/v$E"
  curl -fsSL -o "$WORK/$ZIP" "$BASE/$ZIP"
  WANT=$(curl -fsSL "$BASE/SHASUMS256.txt" | awk -v f="*$ZIP" '$2==f{print $1}')
  GOT=$(sha256sum "$WORK/$ZIP" | cut -d' ' -f1)
  [ -n "$WANT" ] && [ "$WANT" = "$GOT" ] || { echo "Electron zip checksum mismatch ($GOT vs $WANT)"; exit 1; }
  unzip -q "$WORK/$ZIP" -d "$APP"
fi
mv "$APP/electron.exe" "$APP/Burrow Writer.exe"
rm -f "$APP/resources/default_app.asar"

# 2. The app: src, licence and production dependencies
mkdir -p "$APP/resources/app"
cp -r src LICENSE package.json package-lock.json "$APP/resources/app/"
( cd "$APP/resources/app" && npm ci --omit=dev --ignore-scripts --no-audit --no-fund >/dev/null )
rm -f "$APP/resources/app/package-lock.json"
if [ -n "${UNPACKED:-}" ]; then rm -rf "$OUT/win-unpacked"; cp -r "$APP" "$OUT/win-unpacked"; echo "$OUT/win-unpacked"; exit 0; fi

# 3. The installer
cp installer/installer.nsi installer/icon.ico "$WORK/"
sed -i "s/^!define VERSION \".*\"/!define VERSION \"$V\"/" "$WORK/installer.nsi"
( cd "$WORK" && makensis -V2 installer.nsi )
cp "$WORK/dist/Burrow-Writer-Setup-$V.exe" "$OUT/"
sha256sum "$OUT/Burrow-Writer-Setup-$V.exe"
