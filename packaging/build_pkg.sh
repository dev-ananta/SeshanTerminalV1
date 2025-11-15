#!/usr/bin/env bash
set -euo pipefail

# build_pkg.sh
# Usage: ./build_pkg.sh /path/to/YourApp.app [identifier] [version]
# Produces a .pkg installer using pkgbuild

APP_PATH="$1"
if [ -z "$APP_PATH" ] || [ ! -d "$APP_PATH" ]; then
  echo "Usage: $0 /path/to/YourApp.app [identifier] [version]"
  exit 1
fi

IDENTIFIER=${2:-com.ripscriptos.seshanterminal}
VERSION=${3:-1.0}
OUT_PKG="${APP_PATH##*/%.app}.pkg"

# Build the component package
pkgbuild --root "$APP_PATH" --install-location "/Applications" --identifier "$IDENTIFIER" --version "$VERSION" "$OUT_PKG"

echo "Created $OUT_PKG"
