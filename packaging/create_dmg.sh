#!/usr/bin/env bash
set -euo pipefail

# create_dmg.sh
# Usage: ./create_dmg.sh /path/to/YourApp.app [output-name.dmg]
# Requires: hdiutil, ditto

APP_PATH="$1"
if [ -z "$APP_PATH" ] || [ ! -d "$APP_PATH" ]; then
  echo "Usage: $0 /path/to/YourApp.app [output-name.dmg]"
  exit 1
fi

APP_NAME=$(basename "$APP_PATH")
OUTPUT_NAME="${2:-${APP_NAME%.app}.dmg}"
VOLUME_NAME="${3:-SeshanTerminal}"

WORKDIR=$(mktemp -d)
STAGING="$WORKDIR/staging"
mkdir -p "$STAGING"

# Copy app
cp -R "$APP_PATH" "$STAGING/"

# Copy a Volume Icon if present in packaging/ (user must replace placeholder with real .icns)
if [ -f "packaging/.VolumeIcon.icns" ]; then
  cp "packaging/.VolumeIcon.icns" "$STAGING/.VolumeIcon.icns"
  # Hide the icon file
  SetFile -a V "$STAGING/.VolumeIcon.icns" 2>/dev/null || true
fi

# Optional: add a background image (background.png) into a .background folder
# If you want a custom background, place a PNG in packaging/background.png
if [ -f "packaging/background.png" ]; then
  mkdir -p "$STAGING/.background"
  cp "packaging/background.png" "$STAGING/.background/"
fi

# Create DMG
DMG_TMP="$WORKDIR/${OUTPUT_NAME}.tmp.dmg"
DMG_FINAL="$PWD/$OUTPUT_NAME"

# create uncompressed image
hdiutil create -volname "$VOLUME_NAME" -srcfolder "$STAGING" -ov -format UDRW -fs HFS+ -size 100m "$DMG_TMP"

# Mount, make icon and layout changes if desired
MOUNT_DIR="/Volumes/$VOLUME_NAME"
DEVICE=$(hdiutil attach -nobrowse -noverify -mountpoint "$MOUNT_DIR" "$DMG_TMP" | head -n 1 | awk '{print $1}')

# If Volume Icon present, set custom icon flag
if [ -f "$MOUNT_DIR/.VolumeIcon.icns" ]; then
  # Set custom icon bit on the root
  /usr/bin/SetFile -a C "$MOUNT_DIR" 2>/dev/null || true
fi

# Detach
hdiutil detach "$DEVICE" -force

# Convert to compressed read-only image
hdiutil convert "$DMG_TMP" -format UDZO -imagekey zlib-level=9 -o "$DMG_FINAL"

# Cleanup
rm -rf "$WORKDIR"

echo "Created $DMG_FINAL"
