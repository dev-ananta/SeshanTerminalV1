Packaging notes — Icon & Installer

This folder contains helper scripts and the volume icon used when building the distributable DMG/PKG for macOS.

Files:
- `TerminalLogos/` — folder containing 4 PNG logo variants (Terminal_1.png through Terminal_4.png, all 256x256).
- `icon.iconset/` — directory with icon PNGs prepared for `iconutil` (copied from TerminalLogos).
- `.VolumeIcon.icns` — generated DMG volume icon (created from icon.iconset via `iconutil`).
- `create_dmg.sh` — basic script to build a simple compressed DMG containing your `.app`.
- `build_pkg.sh` — simple script to build a `.pkg` using `pkgbuild`.
- `sign_and_notarize.sh` — helper to codesign, build installer from an `.app`, and submit for notarization.

How the icon is controlled for DMG/PKG:
- macOS uses an `.icns` format for icons. For a DMG volume icon, a file named `.VolumeIcon.icns` placed at the root of the mounted volume will be used as the volume icon. You must set the custom-icon attribute on the volume; the `create_dmg.sh` script attempts to set this.
- A `.VolumeIcon.icns` is already generated from the `TerminalLogos` and placed in this folder (`packaging/.VolumeIcon.icns`). The `create_dmg.sh` script will use it automatically when creating the DMG.
- For an application bundle (`.app`) icon, embed an `AppIcon` into the app bundle's asset catalog (`Assets.xcassets`) or replace the `.icns` file at `YourApp.app/Contents/Resources/AppIcon.icns`.

Icon workflow with TerminalLogos:

This repository includes `TerminalLogos/` with 4 PNG variants (Terminal_1.png through Terminal_4.png, all 256x256). The `.VolumeIcon.icns` has already been generated from these logos and is ready to use.

If you need to regenerate or customize the `.icns`:

1. Replace or customize PNGs in `TerminalLogos/`.
2. Copy them to `icon.iconset/` with standard names (e.g., `icon_256x256.png`, `icon_128x128.png`, etc.).
3. Run `iconutil` to generate a new `.icns`:

```bash
iconutil -c icns packaging/icon.iconset -o packaging/.VolumeIcon.icns
```

The `.VolumeIcon.icns` file will be used automatically by `create_dmg.sh` when building the DMG volume icon.

Embedding icon into the `.app` (Xcode process):
- Open your Xcode project or generated Xcode project for the app.
- In the project navigator, open `Assets.xcassets` and create an `AppIcon` image set.
- Drag the appropriate sized PNGs into the corresponding slots in the AppIcon set.
- Ensure the target's `App Icons` entry uses this asset set.
- When you Archive and Export, Xcode will embed the app icon into the `.app` bundle.

Creating the DMG and PKG (manual quick steps):
- Using `create_dmg.sh` (simple):

```bash
# Build your .app (via Xcode or swift build -> generate .app in Xcode)
# Example: assume /path/to/SeshanTerminal.app
./packaging/create_dmg.sh /path/to/SeshanTerminal.app
```

- Using `build_pkg.sh` (simple pkg):

```bash
./packaging/build_pkg.sh /path/to/SeshanTerminal.app com.ripscriptos.seshanterminal 1.0
```

Notes:
- For production-ready installers and DMGs with custom layout, background, and window positioning, we recommend using `create-dmg` (https://github.com/create-dmg/create-dmg) or a more advanced packaging pipeline that sets the Finder window layout and background image via AppleScript.
- For code signing and notarization, use `codesign` and `xcrun notarytool` (preferred) or `xcrun altool` before distributing. Use the included `sign_and_notarize.sh` to automate common steps.

Example full local workflow
---------------------------

1. Build and archive in Xcode (recommended) or `swift build` for development.
2. Export the `.app` from the Xcode archive (or use the built `.app`).
3. Run the helper to sign, build a `.pkg`, and notarize (the script will build a `.pkg` when given an `.app`):

```bash
export SIGNING_IDENTITY="Developer ID Application: Your Name (TEAMID)"
export INSTALLER_SIGNING_IDENTITY="Developer ID Installer: Your Name (TEAMID)"
export NOTARY_KEY_PATH="/path/to/AuthKey_ABC123DEFG.p8"
export NOTARY_KEY_ID="ABC123DEFG"
export NOTARY_ISSUER="TEAMID"
export BUNDLE_ID="io.yourcompany.SeshanTerminal"
export VERSION="1.0"
./packaging/sign_and_notarize.sh /path/to/SeshanTerminal.app
```

4. Optionally create a DMG from the signed `.app` or signed `.pkg` using `create_dmg.sh`.

Xcode-based process (recommended for macOS .app/.pkg distribution)

1. Open the Xcode project (you can generate one via `swift package generate-xcodeproj` or open an Xcode project created for this app).
2. Configure the project's asset catalog (`Assets.xcassets`) to include the AppIcon set and populate with appropriate PNGs.
3. Update the project bundle identifier and version.
4. Build -> Product -> Archive.
5. In the Organizer, select the archive, then `Distribute App`.
   - Choose `Developer ID` if you want to distribute outside the App Store (requires signing)
   - Choose `App Store Connect` for App Store distribution
   - Select the appropriate export options (signing, notarization, installer package)
6. Export will create an `.app` and/or `.pkg` depending on options.
7. Use the `.app` to create a `.dmg` as above (or use Xcode's export options that produce an installer).

This README provides helper scripts and pre-generated icons for packaging SeshanTerminal as a distributable DMG or PKG. The `.VolumeIcon.icns` is ready to use with `create_dmg.sh`. The `sign_and_notarize.sh` script automates code signing and notarization for macOS distribution.
 
Signing and notarization
------------------------

This repository includes a helper `packaging/sign_and_notarize.sh` which assists with codesigning and submitting an artifact for notarization. It supports the modern `notarytool` API-key flow and falls back to the older `altool` approach when an app-specific password is provided.

Quick usage examples:

```bash
# Recommended: notarytool with API key
export SIGNING_IDENTITY="Developer ID Application: Your Name (TEAMID)"
export NOTARY_KEY_PATH="/path/to/AuthKey_ABC123DEFG.p8"
export NOTARY_KEY_ID="ABC123DEFG"
export NOTARY_ISSUER="TEAMID"
./packaging/sign_and_notarize.sh /path/to/SeshanTerminal.pkg

# Fallback: Apple ID + app-specific password
export SIGNING_IDENTITY="Developer ID Application: Your Name (TEAMID)"
export APPLE_ID="you@example.com"
export APP_SPECIFIC_PASSWORD="app-specific-password"
export BUNDLE_ID="io.yourcompany.SeshanTerminal"
./packaging/sign_and_notarize.sh /path/to/SeshanTerminal.dmg
```

Notes:
- Provide `SIGNING_IDENTITY` to allow the script to perform `codesign`. If the artifact is already signed, you may skip this, but notarization credentials are still required.
- Prefer `NOTARY_KEY_PATH` + `NOTARY_KEY_ID` + `NOTARY_ISSUER` for `xcrun notarytool`. If unavailable, use `APPLE_ID` + `APP_SPECIFIC_PASSWORD` (altool fallback).
- The script will attempt to `staple` the notarization ticket using `xcrun stapler` when available.
