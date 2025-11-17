# SeshanTerminal V1

A native macOS terminal application built with SwiftUI that provides a web-based interface to interact with local shell environments via WebSocket.

```
Please Note That The SeshanTerminal V1 Is A Discontinued Project; However A V2 May Release In The Future.
```
## Features

- **SwiftUI Interface**: Modern native macOS UI with terminal emulation
- **WebSocket Bridge**: Real-time bidirectional communication via WebSocket
- **PTY Support**: Full pseudo-terminal implementation for spawning interactive shells
- **NIO-based Server**: Asynchronous networking with Swift NIO framework
- **Web Frontend**: Browser-based terminal using xterm.js (included)
- **Local Server**: HTTP+WebSocket server running on `127.0.0.1:8080`
- **HTTPS Support**: Self-signed local certificates for secure connections (https://localhost:8080)
- **Multiple Terminal Tabs**: Create, switch, and manage multiple isolated terminal sessions
- **Theme Customization**: Built-in themes - Catppuccin, Dracula, OneDark, Seshan
- **Python Support**: Auto-detection of python3, environment isolation, python→python3 aliasing
- **Shell Isolation**: Each tab has its own PTY, environment variables, and working directory

## Architecture

### Targets

1. **PtyBridge** (C Module)
   - PTY creation and process spawning via `spawn_pty()`
   - POSIX terminal I/O management
   - macOS-specific pty functions (`openpty`, `ioctl`, etc.)
   - Python environment auto-configuration with PYTHONUNBUFFERED and python→python3 aliasing

2. **SeshanTerminal** (Swift Executable)
   - SwiftUI app entry point (`SeshanTerminalApp`)
   - Multi-tab terminal UI view (`ContentView`)
   - Session management (`SessionManager`) for isolated terminal sessions
   - Observable session class (`TerminalSession`) with per-session PTY
   - Theme system (`ThemeManager`, `TerminalTheme`) with 4 built-in themes
   - NIO server with HTTPS support (`LocalServer`)
   - HTTP handler for static files (`HTTPHandler`)
   - WebSocket PTY bridge (`WebSocketPtyHandler`)
   - Certificate helper for self-signed HTTPS certs (`CertificateHelper`)

### New Components (v2)

#### SessionManager
- Manages array of independent `TerminalSession` objects
- Tracks active session ID
- Supports creating/closing sessions
- Maintains at least one session minimum

#### TerminalSession
- Per-session PTY isolation
- Independent read/write queues via DispatchQueue
- Per-session environment variables (PYTHONUNBUFFERED=1, python alias)
- Working directory per session
- Lifecycle management (start/stop)

#### ThemeManager + TerminalTheme
- 4 built-in themes with custom colors:
  - **Catppuccin**: Soft, warm color palette
  - **Dracula**: Dark with vibrant accents
  - **OneDark**: Atom One Dark inspired
  - **Seshan**: Green-on-black matrix style
- Customizable: background, foreground, accent, cursor colors
- Reactive theme switching with immediate UI update

#### CertificateHelper
- Generates self-signed HTTPS certificates on first run
- Uses OpenSSL command-line tool (available on macOS)
- Caches certificates in ~/Library/Application\ Support/SeshanTerminal/Certs/
- Certificates valid for 365 days
- Auto-generated for localhost domain

### Data Flow

```
User Input (SwiftUI) → ActiveSession.send() → Darwin.write() → PTY Master FD
PTY → Darwin.read() → DispatchSourceRead → TerminalSession.output → UI Update
WebSocket Client → WebSocketPtyHandler.channelRead() → PTY Master FD
PTY → WebSocketPtyHandler.spawnPTYAndStartReading() → WebSocket Frame → Client
```

### Multi-Session Flow

```
SessionManager (ObservableObject)
├── TerminalSession #1 (PTY + Env A)
├── TerminalSession #2 (PTY + Env B)  ← Active
└── TerminalSession #N (PTY + Env N)

Tab Click → SessionManager.setActiveSession(id) → activeSessionId updates
ContentView observes activeSessionId → displays activeSession.output
```

### Data Flow

```
User Input (SwiftUI) → TerminalViewModel.send() → Darwin.write() → PTY Master FD
PTY → Darwin.read() → DispatchSourceRead → TerminalViewModel.output → UI Update
WebSocket Client → WebSocketPtyHandler.channelRead() → PTY Master FD
PTY → WebSocketPtyHandler.spawnPTYAndStartReading() → WebSocket Frame → Client
```

## Usage

### Running the App

```bash
swift build
.build/debug/SeshanTerminal
```

The app opens and automatically starts:
- Server on **https://localhost:8080** (HTTPS by default)
- SwiftUI terminal view with Python 3 REPL
- One initial terminal session

### Terminal Tabs

- **Create Tab**: Click `+` button to spawn new isolated terminal session
- **Switch Tab**: Click any tab label to switch active session
- **Close Tab**: Click `x` on tab (minimum 1 tab always remains)
- **Isolation**: Each tab has separate PTY, environment, working directory

### Theme Selection

- Click **🎨** (palette) icon to select theme
- Options: Catppuccin, Dracula, OneDark, Seshan
- Theme applies immediately to active terminal

### Python Support

- Auto-detects Python 3 on system
- Sets `PYTHONUNBUFFERED=1` for unbuffered output
- Creates `alias python=python3` in shell
- Supports running Python scripts and REPL

### HTTPS Access

- Navigate to **https://localhost:8080** in browser (Safari/Chrome)
- Self-signed certificate auto-generated on first run
- Certificate stored in: `~/Library/Application Support/SeshanTerminal/Certs/`
- Browser may show security warning (expected for self-signed cert)

## Packaging & Notarization

This repository includes helper packaging scripts in the `packaging/` folder to create a DMG or a PKG and to assist with codesigning and notarization.

- `packaging/create_dmg.sh` — simple DMG builder (uses a `.VolumeIcon.icns` if present on the volume).
- `packaging/build_pkg.sh` — builds a `.pkg` from an `.app` using `pkgbuild`.
- `packaging/sign_and_notarize.sh` — helper script to perform `codesign` and submit artifacts to Apple's notarization service (`notarytool` recommended, `altool` fallback supported).

Notarization notes:
- Prefer using `xcrun notarytool` with an API key: set `NOTARY_KEY_PATH`, `NOTARY_KEY_ID`, and `NOTARY_ISSUER` environment variables before running `packaging/sign_and_notarize.sh`.
- As a fallback you can use `APPLE_ID` and `APP_SPECIFIC_PASSWORD` (app-specific password) with `BUNDLE_ID` set for `altool` submissions.
- The `sign_and_notarize.sh` script will attempt to staple the notarization ticket with `xcrun stapler` when available.

Example (recommended, using notarytool):
```
export SIGNING_IDENTITY="Developer ID Application: Your Name (TEAMID)"
export NOTARY_KEY_PATH="/path/to/AuthKey_ABC123DEFG.p8"
export NOTARY_KEY_ID="ABC123DEFG"
export NOTARY_ISSUER="TEAMID"
./packaging/sign_and_notarize.sh /path/to/SeshanTerminal.pkg
```

If you prefer to sign/notarize locally via Xcode's Organizer, that workflow is also suitable — the helper scripts are provided as a lightweight alternative for CI or local terminal workflows.
 
Quick checklist for producing distributables
------------------------------------------

- Build the app (recommended: Archive in Xcode for production builds). For development you can use `swift build` but Xcode Archives are recommended for proper code signing:

```bash
# Xcode: Product -> Archive -> Export (Developer ID)
# or
swift build -c release
```

- Create an installer package from the `.app` (the helper script will do this if you pass an `.app`):

```bash
# The sign_and_notarize.sh script can accept an .app and will build a pkg
./packaging/sign_and_notarize.sh /path/to/SeshanTerminal.app
```

- Create a DMG (optional):

```bash
# create a DMG using the helper; optionally ensure packaging/.VolumeIcon.icns exists on the mounted volume
./packaging/create_dmg.sh /path/to/SeshanTerminal.app
```

CI (GitHub Actions) example (high level)
----------------------------------------

Below is a minimal GitHub Actions job snippet demonstrating how you might run build, sign, and notarize steps using repository secrets. This is a template — adapt to your CI environment.

```yaml
jobs:
  build-and-notarize:
    runs-on: macos-latest
    steps:
      - uses: actions/checkout@v4
      - name: Install dependencies
        run: xcode-select --install || true
      - name: Build (Xcode Archive)
        run: |
          xcodebuild -project YourProject.xcodeproj -scheme SeshanTerminal -configuration Release -archivePath build/SeshanTerminal.xcarchive archive
          xcodebuild -exportArchive -archivePath build/SeshanTerminal.xcarchive -exportOptionsPlist ExportOptions.plist -exportPath build/export
      - name: Sign & Notarize
        env:
          SIGNING_IDENTITY: ${{ secrets.SIGNING_IDENTITY }}
          INSTALLER_SIGNING_IDENTITY: ${{ secrets.INSTALLER_SIGNING_IDENTITY }}
          NOTARY_KEY_PATH: ${{ secrets.NOTARY_KEY_BASE64 }} # store key base64 and write to file in runner
          NOTARY_KEY_ID: ${{ secrets.NOTARY_KEY_ID }}
          NOTARY_ISSUER: ${{ secrets.NOTARY_ISSUER }}
        run: |
          echo "$NOTARY_KEY_PATH" | base64 --decode > notary.p8
          ./packaging/sign_and_notarize.sh build/export/SeshanTerminal.pkg
```

Security notes:
- Never store raw private keys or passwords directly in repository; use CI secrets. For `notarytool` prefer App Store Connect API keys (.p8) with restricted access.
- Test the process locally before adding to CI to validate identities, bundle identifiers, and the exported `.app`/`.pkg` layout.

## Project Structure

```
SeshanTerminal/
├── Package.swift                          # Swift Package manifest (with NIOSSL)
├── README.md                              # This file
├── .gitignore                             # Git ignore rules
├── SeshanTerminal/
│   ├── Bridging-Header.h                  # C header bridge
│   ├── Sources/
│   │   ├── SeshanTerminalApp.swift        # @main app entry point
│   │   ├── ContentView.swift              # Multi-tab SwiftUI terminal view with themes + logo
│   │   ├── SessionManager.swift           # Tab/session lifecycle management
│   │   ├── TerminalSession.swift          # Per-session PTY + environment isolation
│   │   ├── ThemeManager.swift             # Theme state management
│   │   ├── TerminalViewModel.swift        # Legacy MVVM (deprecated, use TerminalSession)
│   │   ├── LocalServer.swift              # NIO server with HTTPS support
│   │   ├── HTTPStaticFileHandler.swift    # HTTP handler for files + logo assets
│   │   ├── WebSocketHandler.swift         # WebSocket PTY bridge
│   │   ├── CertificateHelper.swift        # Self-signed HTTPS cert generation
│   │   ├── PtyBridge/
│   │   │   ├── PtyBridge.c                # C implementation (python support)
│   │   │   └── include/
│   │   │       ├── PtyBridge.h            # C header
│   │   │       └── module.modulemap       # Module mapping
│   │   └── Bridging-Header.h              # Swift↔C bridge
│   ├── Resources/
│   │   ├── AppIcon.icns                   # Application icon for .app bundle
│   │   ├── TerminalLogos/                 # 4 logo variants (256x256 PNG)
│   │   │   ├── Terminal_1.png
│   │   │   ├── Terminal_2.png
│   │   │   ├── Terminal_3.png
│   │   │   └── Terminal_4.png
│   └── Web/
│       ├── index.html                     # Frontend HTML with logo display
│       ├── xterm.css                      # Terminal styling
│       └── xterm.js                       # xterm.js library
├── packaging/
│   ├── README.md                          # Packaging instructions
│   ├── TerminalLogos/                     # Copy of logo resources for packaging
│   ├── icon.iconset/                      # Icon set for DMG volume icon
│   ├── .VolumeIcon.icns                   # Generated DMG volume icon
│   ├── create_dmg.sh                      # DMG builder script
│   ├── build_pkg.sh                       # PKG builder script
│   └── sign_and_notarize.sh               # Code signing & notarization helper
└── LICENSE                                # License file
```

## Requirements

- macOS 13.0+
- Swift 5.9+
- Xcode 15+ (for development)
- OpenSSL (included with macOS, used for HTTPS cert generation)

## Implementation Details

### PTY Management

- Uses `openpty()` to create pseudo-terminal pairs per session
- `spawn_pty()` forks a child process and redirects stdio to the slave terminal
- Each session monitors its own master FD with `DispatchSourceRead` for async I/O
- Supports multiple concurrent PTY connections (one per tab)
- Environment setup: `PYTHONUNBUFFERED=1`, `alias python=python3` in shell init

### Networking

- **HTTP/HTTPS**: Serves static files (index.html, xterm assets) on port 8080
- **HTTPS**: Self-signed certificates auto-generated using OpenSSL
- **WebSocket**: Upgrades HTTP connections for bidirectional PTY communication
- **Server**: `MultiThreadedEventLoopGroup` handles concurrent connections
- **SSL/TLS**: NIOSSLServerHandler for secure connections (https://localhost:8080)

### Memory & Error Handling

- Proper file descriptor cleanup with `Darwin.close()`
- Process termination with `Darwin.kill()` on session close
- DispatchSource cancellation handlers for resource cleanup
- Non-blocking I/O with `fcntl(F_SETFL, O_NONBLOCK)`
- Per-session cleanup: each tab closes its own PTY on close

### Session Isolation

- Each `TerminalSession` has unique:
  - UUID identifier
  - Dedicated PTY (master/slave pair)
  - Dedicated DispatchQueue for reads
  - Independent output buffer
  - Configurable working directory
  - Isolated environment variables
- Sessions don't interfere: closing one doesn't affect others
- Switching tabs: just changes `SessionManager.activeSessionId` binding

### Theme System

- Four built-in color themes with customizable palettes
- `ThemeManager` tracks current theme as `@Published` property
- `ContentView` subscribes to theme changes for reactive UI updates
- Colors applied to: background, foreground, accent, cursor
- Themes immediately reflected in running terminal

### HTTPS Certificate Generation

- Runs on first app start if certs don't exist
- Uses system `openssl` command: 
  ```bash
  openssl req -x509 -newkey rsa:4096 -keyout key.pem -out cert.pem -days 365 -nodes
  ```
- Certs stored: `~/Library/Application Support/SeshanTerminal/Certs/`
- Valid for 365 days
- Self-signed for localhost only

## Notes

### v2.0 Features (Latest)
- Multiple terminal tabs with session isolation
- HTTPS support with auto-generated self-signed certificates
- Theme customization (4 built-in themes)
- Python 3 auto-detection and environment aliasing
- Per-session environment variables and working directories

### Legacy Components
- `TerminalViewModel.swift` - Original single-session implementation, kept for reference
- Consider migrating to `TerminalSession` for new features

### Known Limitations
- HTTPS certificates are self-signed (browser warnings expected)
- Only supports macOS 13.0+ (OpenSSL/PTY availability)
- WebSocket handler uses `/bin/zsh`, native view uses python3 (configurable)
- VS Code editor may show false "module not found" warnings despite successful builds
