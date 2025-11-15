#!/bin/zsh
set -euo pipefail

# sign_and_notarize.sh
# Helper to codesign and notarize a macOS bundle (.app, .pkg, .dmg).
# Usage:
#   ./sign_and_notarize.sh /path/to/MyApp.app
# Environment variables:
#   SIGNING_IDENTITY        - Codesign identity (e.g. "Developer ID Application: Your Name (TEAMID)")
#   BUNDLE_ID               - Primary bundle identifier (required for altool fallback)
#   NOTARY_KEY_PATH         - Path to Notary API key (.p8)
#   NOTARY_KEY_ID           - Notary API key id
#   NOTARY_ISSUER           - Notary API issuer (issuer/team id)
#   APPLE_ID                - Apple ID (email) for altool fallback
#   APP_SPECIFIC_PASSWORD   - App-specific password for altool fallback
#
# Notes:
# - Prefers `xcrun notarytool` with API key if `NOTARY_KEY_PATH`/`NOTARY_KEY_ID`/`NOTARY_ISSUER` are provided.
# - Falls back to `xcrun altool` if APPLE_ID and APP_SPECIFIC_PASSWORD are provided.
# - The script does not create .app bundles or DMGs; pass the path to the built artifact.

if [ "$#" -lt 1 ]; then
  echo "Usage: $0 /path/to/Artifact.app|.pkg|.dmg"
  exit 2
fi

ARTIFACT=$1

if [ ! -e "$ARTIFACT" ]; then
  echo "Error: artifact not found: $ARTIFACT"
  exit 3
fi

# If user passed an .app, we'll build a pkg from it later. Remember original.
ORIGINAL_ARTIFACT="$ARTIFACT"
IS_APP=0
if [[ "$ARTIFACT" == *.app ]]; then
  IS_APP=1
  APP_PATH="$ARTIFACT"
fi

SIGN_ID=${SIGNING_IDENTITY:-}
if [ -n "$SIGN_ID" ]; then
  echo "Signing artifact with identity: $SIGN_ID"
  # If artifact is an .app, sign the app bundle. Otherwise sign the artifact directly.
  if [ "$IS_APP" -eq 1 ]; then
    echo "Signing .app bundle: $APP_PATH"
    codesign --timestamp --options runtime --deep --sign "$SIGN_ID" "$APP_PATH"
    echo "Verifying codesign for app..."
    codesign --verify --deep --strict "$APP_PATH" || { echo 'codesign verification failed for .app'; exit 4; }
  else
    codesign --timestamp --options runtime --deep --sign "$SIGN_ID" "$ARTIFACT"
    echo "Verifying codesign..."
    codesign --verify --deep --strict "$ARTIFACT" || { echo 'codesign verification failed'; exit 4; }
  fi
else
  echo "Warning: SIGNING_IDENTITY not set. Skipping codesign step." >&2
fi

# If provided an .app, build a pkg from it now. The resulting pkg becomes the artifact to notarize.
if [ "$IS_APP" -eq 1 ]; then
  if ! command -v pkgbuild >/dev/null 2>&1; then
    echo "pkgbuild not found; cannot create installer pkg" >&2
    exit 9
  fi

  if [ -z "${BUNDLE_ID:-}" ]; then
    echo "BUNDLE_ID is required to build a pkg from an .app. Set BUNDLE_ID environment variable." >&2
    exit 10
  fi

  VERSION=${VERSION:-1.0}
  TMPDIR=$(mktemp -d)
  PKG_UNSIGNED="$TMPDIR/${BUNDLE_ID}-${VERSION}.pkg"
  PKG_SIGNED="$TMPDIR/${BUNDLE_ID}-${VERSION}-signed.pkg"

  echo "Building unsigned pkg: $PKG_UNSIGNED"
  pkgbuild --component "$APP_PATH" --install-location /Applications --identifier "$BUNDLE_ID" --version "$VERSION" "$PKG_UNSIGNED"

  # If an installer signing identity is provided, sign the pkg using productsign
  INSTALLER_SIGN_ID=${INSTALLER_SIGNING_IDENTITY:-}
  if [ -n "$INSTALLER_SIGN_ID" ]; then
    if ! command -v productsign >/dev/null 2>&1; then
      echo "productsign not found; cannot sign installer pkg" >&2
      exit 11
    fi
    echo "Signing installer pkg with identity: $INSTALLER_SIGN_ID"
    productsign --sign "$INSTALLER_SIGN_ID" "$PKG_UNSIGNED" "$PKG_SIGNED"
    ARTIFACT="$PKG_SIGNED"
  else
    ARTIFACT="$PKG_UNSIGNED"
  fi

  echo "Packaging complete; artifact to notarize: $ARTIFACT"
  # ensure tmpdir is cleaned up on exit
  trap 'rm -rf "$TMPDIR"' EXIT
fi

# Determine notarization method
if [ -n "${NOTARY_KEY_PATH:-}" ] && [ -n "${NOTARY_KEY_ID:-}" ] && [ -n "${NOTARY_ISSUER:-}" ]; then
  echo "Using xcrun notarytool with API key to submit for notarization."
  if ! command -v xcrun >/dev/null 2>&1; then
    echo "xcrun not found in PATH" >&2
    exit 5
  fi

  xcrun notarytool submit "$ARTIFACT" \
    --key "$NOTARY_KEY_PATH" --key-id "$NOTARY_KEY_ID" --issuer "$NOTARY_ISSUER" --wait
  NOTARY_OK=$?
  if [ "$NOTARY_OK" -ne 0 ]; then
    echo "Notarization failed (notarytool exit $NOTARY_OK)" >&2
    exit 6
  fi
elif [ -n "${APPLE_ID:-}" ] && [ -n "${APP_SPECIFIC_PASSWORD:-}" ]; then
  echo "Using xcrun altool fallback to submit for notarization."
  if [ -z "${BUNDLE_ID:-}" ]; then
    echo "BUNDLE_ID is required for altool fallback. Set BUNDLE_ID environment variable." >&2
    exit 7
  fi

  xcrun altool --notarize-app -f "$ARTIFACT" --primary-bundle-id "$BUNDLE_ID" -u "$APPLE_ID" -p "$APP_SPECIFIC_PASSWORD"
  echo "Submitted to altool; polling not implemented in fallback script. Check the request status in App Store Connect or use xcrun altool --notarization-info <id> -u <appleid> -p <pw>."
else
  echo "No notarization credentials provided. Provide NOTARY_KEY_* or APPLE_ID+APP_SPECIFIC_PASSWORD to notarize." >&2
  exit 8
fi

echo "Stapling notarization ticket (best-effort)."
if command -v xcrun >/dev/null 2>&1 && command -v stapler >/dev/null 2>&1; then
  xcrun stapler staple "$ARTIFACT" || echo "Staple failed; file may still be notarized." >&2
else
  echo "Stapler or xcrun not available; please staple manually if needed." >&2
fi

echo "Notarization flow completed for $ARTIFACT"
