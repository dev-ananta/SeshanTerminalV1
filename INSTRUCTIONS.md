# Packaging Instructions for SeshanTerminal

This document provides comprehensive instructions for building and packaging SeshanTerminal as distributable macOS applications (.app, .pkg, .dmg).

## Prerequisites

- macOS 13.0+
- Swift 5.9+
- Xcode 15+ (recommended for production builds)
- Command line tools: `xcode-select --install`

## Building the Application (.app)

### Method 1: Xcode Archive (Recommended for Production)

1. Generate Xcode project from Swift Package:
```bash
swift package generate-xcodeproj
```

2. Open the generated `SeshanTerminal.xcodeproj` in Xcode

3. Configure the app icon:
   - In Xcode, go to `Assets.xcassets`
   - Create or update the `AppIcon` image set
   - Add appropriate PNG sizes (16x16, 32x32, 128x128, 256x256, 512x512, 1024x1024)

4. Set bundle identifier and version:
   - Select the project in navigator
   - Update bundle identifier (e.g., `com.yourcompany.SeshanTerminal`)
   - Set version and build number

5. Archive the app:
   - Product → Archive
   - Wait for archive to complete

6. Export the .app:
   - In Organizer, select the archive
   - Click "Distribute App"
   - Choose "Developer ID" (for distribution outside App Store)
   - Select export options and save the .app

### Method 2: Swift Build (Development)

```bash
# Build in release mode
swift build -c release

# The executable will be at .build/release/SeshanTerminal
# Note: This creates a command-line executable, not a .app bundle
```

## Creating a .pkg Installer

Use the provided `build_pkg.sh` script:

```bash
# Basic usage
./packaging/build_pkg.sh /path/to/SeshanTerminal.app

# With custom identifier and version
./packaging/build_pkg.sh /path/to/SeshanTerminal.app com.yourcompany.seshanterminal 1.0.0
```

This creates a .pkg file that installs the app to `/Applications`.

## Creating a .dmg Disk Image

Use the provided `create_dmg.sh` script:

```bash
# Basic usage
./packaging/create_dmg.sh /path/to/SeshanTerminal.app

# With custom output name
./packaging/create_dmg.sh /path/to/SeshanTerminal.app CustomName.dmg

# With custom volume name
./packaging/create_dmg.sh /path/to/SeshanTerminal.app SeshanTerminal.dmg SeshanTerminal
```

The script automatically includes the volume icon if `packaging/.VolumeIcon.icns` exists.

### Customizing DMG Appearance

For production DMGs with custom backgrounds and layouts, consider using `create-dmg` (https://github.com/create-dmg/create-dmg) instead of the basic script.

## Code Signing and Notarization

Use the provided `sign_and_notarize.sh` script for automated signing and notarization.

### Prerequisites for Signing

1. **Developer Account**: Apple Developer Program membership
2. **Certificates**: Valid Developer ID Application and Installer certificates
3. **Notarization**: App Store Connect API key or app-specific password

### Method 1: NotaryTool with API Key (Recommended)

```bash
# Set environment variables
export SIGNING_IDENTITY="Developer ID Application: Your Name (TEAMID)"
export INSTALLER_SIGNING_IDENTITY="Developer ID Installer: Your Name (TEAMID)"
export NOTARY_KEY_PATH="/path/to/AuthKey_ABC123DEFG.p8"
export NOTARY_KEY_ID="ABC123DEFG"
export NOTARY_ISSUER="TEAMID"
export BUNDLE_ID="com.yourcompany.SeshanTerminal"
export VERSION="1.0.0"

# Sign and notarize
./packaging/sign_and_notarize.sh /path/to/SeshanTerminal.app
```

For .app input, the script will:
1. Sign the .app bundle
2. Create a signed .pkg installer
3. Submit for notarization
4. Staple the notarization ticket

### Method 2: Altool Fallback

```bash
# Set environment variables
export SIGNING_IDENTITY="Developer ID Application: Your Name (TEAMID)"
export APPLE_ID="you@example.com"
export APP_SPECIFIC_PASSWORD="app-specific-password"
export BUNDLE_ID="com.yourcompany.SeshanTerminal"

# Sign and notarize
./packaging/sign_and_notarize.sh /path/to/SeshanTerminal.pkg
```

### Manual Signing (Without Script)

```bash
# Sign the app bundle
codesign --timestamp --options runtime --deep --sign "Developer ID Application: Your Name (TEAMID)" /path/to/SeshanTerminal.app

# Sign the installer package
productsign --sign "Developer ID Installer: Your Name (TEAMID)" unsigned.pkg signed.pkg

# Submit for notarization
xcrun notarytool submit signed.pkg --key /path/to/AuthKey.p8 --key-id KEYID --issuer ISSUER --wait

# Staple the ticket
xcrun stapler staple signed.pkg
```

## Icon Management

### Application Icon (.app)

The app icon is embedded in the .app bundle's `Contents/Resources/AppIcon.icns`. Configure this through Xcode's asset catalog.

### DMG Volume Icon

The DMG volume icon uses `packaging/.VolumeIcon.icns`. To regenerate:

1. Place PNG variants in `packaging/TerminalLogos/` (Terminal_1.png through Terminal_4.png, 256x256)
2. Copy to iconset: `cp packaging/TerminalLogos/*.png packaging/icon.iconset/`
3. Generate icns: `iconutil -c icns packaging/icon.iconset -o packaging/.VolumeIcon.icns`

## Distribution Checklist

- [ ] Build .app using Xcode Archive
- [ ] Test the .app locally
- [ ] Create .pkg installer
- [ ] Create .dmg (optional)
- [ ] Code sign all artifacts
- [ ] Submit for notarization
- [ ] Verify notarization status
- [ ] Staple notarization tickets
- [ ] Test signed/notarized artifacts on clean macOS system

## Troubleshooting

### Common Issues

**Codesign fails**: Ensure certificates are valid and installed in Keychain
**Notarization rejected**: Check for hardened runtime issues or missing entitlements
**DMG creation fails**: Ensure hdiutil and SetFile are available
**PKG build fails**: Verify pkgbuild is installed (comes with Command Line Tools)

### Verification Commands

```bash
# Verify code signature
codesign --verify --deep --strict /path/to/SeshanTerminal.app

# Check notarization status
xcrun notarytool log REQUEST-ID --key /path/to/AuthKey.p8 --key-id KEYID --issuer ISSUER

# Verify stapling
xcrun stapler validate /path/to/SeshanTerminal.pkg
```

## CI/CD Integration

For automated builds, use the scripts in GitHub Actions or similar CI systems. Store signing credentials as secrets and use the environment variables as shown in the examples above.