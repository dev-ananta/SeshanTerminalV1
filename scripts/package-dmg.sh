#!/usr/bin/env bash
# Turns the .app built by electron-builder into a .dmg that a standard
# (non-admin) macOS user can install:
#   1. fix node-pty's helper permissions
#   2. ad-hoc sign everything (required for Apple Silicon; no Apple ID needed)
#   3. prove the packaged app can start a shell
#   4. build a compressed DMG with an install guide inside
#
# Usage: scripts/package-dmg.sh [arm64|x64]   (defaults to this Mac's arch)
set -euo pipefail

cd "$(dirname "$0")/.."

ARCH="${1:-$(uname -m)}"
[[ "$ARCH" == "x86_64" ]] && ARCH="x64"

NAME="$(node -p "require('./package.json').build.productName")"
VERSION="$(node -p "require('./package.json').version")"
SLUG="$(echo "$NAME" | tr ' ' '-')"

APP="$(find dist -maxdepth 2 -type d -name "$NAME.app" | head -n 1)"
if [[ -z "$APP" ]]; then
  echo "error: could not find '$NAME.app' under dist/. Run 'npm run pack:mac' first." >&2
  exit 1
fi
echo "==> Packaging $APP ($ARCH)"

UNPACKED="$APP/Contents/Resources/app.asar.unpacked"

# 1. node-pty's spawn-helper must be executable.
find "$UNPACKED/node_modules/node-pty" -type f -name spawn-helper -exec chmod 755 {} +

# 2. Ad-hoc signing, inside-out. Ad-hoc ("-") signing needs no certificate.
xattr -cr "$APP"
find "$UNPACKED" -type f \( -name '*.node' -o -name 'spawn-helper' -o -name '*.dylib' \) \
  -exec codesign --force --sign - {} \;
codesign --force --deep --sign - "$APP"
codesign --verify --deep --strict --verbose=2 "$APP"

# 3. Smoke test: load node-pty through the packaged app and run a command.
echo "==> Smoke-testing the terminal backend"
ELECTRON_RUN_AS_NODE=1 "$APP/Contents/MacOS/$NAME" -e '
  const pty = require(process.argv[1]);
  const p = pty.spawn("/bin/sh", ["-c", "echo prism-pty-ok"], { cols: 80, rows: 24 });
  let out = "";
  p.onData((d) => { out += d; });
  p.onExit(() => {
    if (!out.includes("prism-pty-ok")) { console.error("PTY test failed, got:", JSON.stringify(out)); process.exit(1); }
    console.log("PTY test passed");
    process.exit(0);
  });
  setTimeout(() => { console.error("PTY test timed out"); process.exit(1); }, 15000);
' "$PWD/$APP/Contents/Resources/app.asar/node_modules/node-pty"

# 4. Build the DMG.
STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT
cp -R "$APP" "$STAGE/"
cp "scripts/dmg-readme.txt" "$STAGE/How to install (no admin needed).txt"

DMG="dist/$SLUG-$VERSION-$ARCH.dmg"
rm -f "$DMG"
for attempt in 1 2 3 4 5; do
  if hdiutil create -volname "$NAME" -srcfolder "$STAGE" -fs HFS+ -format UDZO -ov "$DMG"; then
    break
  fi
  echo "hdiutil failed (attempt $attempt), retrying…" >&2
  sleep $((attempt * 3))
  [[ $attempt -eq 5 ]] && exit 1
done

hdiutil verify "$DMG"
( cd dist && shasum -a 256 "$(basename "$DMG")" > "$(basename "$DMG").sha256" )
echo "==> Built $DMG"
