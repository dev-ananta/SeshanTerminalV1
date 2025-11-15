Packaging notes — Icon & Installer

This folder contains helper scripts and the volume icon used when building the distributable DMG/PKG for macOS.

Files:
- `create_dmg.sh` — basic script to build a simple compressed DMG containing your `.app`.
- `build_pkg.sh` — simple script to build a `.pkg` using `pkgbuild`.
- `sign_and_notarize.sh` — helper to codesign, build installer from an `.app`, and submit for notarization.

How the icon is controlled for DMG/PKG:
- macOS uses an `.icns` format for icons. For a DMG volume icon, a file named `.VolumeIcon.icns` placed at the root of the mounted volume will be used as the volume icon. You must set the custom-icon attribute on the volume; the `create_dmg.sh` script attempts to set this.
- For an application bundle (`.app`) icon, embed an `AppIcon` into the app bundle's asset catalog (`Assets.xcassets`) or replace the `.icns` file at `YourApp.app/Contents/Resources/AppIcon.icns`.

How to generate a proper `.icns` from PNG sources:
1. Create an `icon.iconset` directory with PNGs of the appropriate sizes (recommended 16x16, 32x32, 128x128, 256x256, 512x512, 1024x1024). Example names:
   - `icon_16x16.png`
   - `icon_16x16@2x.png` (32x32)
   - `icon_32x32.png`
   - `icon_32x32@2x.png` (64x64)
   - `icon_128x128.png`
   - `icon_128x128@2x.png` (256x256)
   - `icon_256x256.png`
   - `icon_256x256@2x.png` (512x512)
   - `icon_512x512.png`
   - `icon_512x512@2x.png` (1024x1024)

2. Run `iconutil` to convert:

```bash
iconutil -c icns path/to/icon.iconset -o packaging/MyApp.icns
```

3. Place the generated `MyApp.icns` at `packaging/.VolumeIcon.icns` (rename as `.VolumeIcon.icns`) on the volume you use to build the DMG so Finder will use it as the mounted volume icon.

Note: This repository no longer includes a placeholder `.VolumeIcon.icns`. Generate one locally if you want a custom DMG icon.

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

This README provides the minimal scripts to get started. Replace the placeholder icon in `packaging/.VolumeIcon.icns` with a real `.icns` generated via `iconutil` to control the displayed icon for the DMG volume.
 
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
