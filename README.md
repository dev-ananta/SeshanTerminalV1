# SeshanTerminal

A native macOS terminal application built with SwiftUI that provides a web-based interface to interact with local shell environments via WebSocket.

## Features

- **SwiftUI Interface**: Modern native macOS UI with terminal emulation
- **WebSocket Bridge**: Real-time bidirectional communication via WebSocket
- **PTY Support**: Full pseudo-terminal implementation for spawning interactive shells
- **NIO-based Server**: Asynchronous networking with Swift NIO framework
- **Web Frontend**: Browser-based terminal using xterm.js (included)
- **Local Server**: HTTP+WebSocket server running on `127.0.0.1:8080`

## Architecture

### Targets

1. **PtyBridge** (C Module)
   - PTY creation and process spawning via `spawn_pty()`
   - POSIX terminal I/O management
   - macOS-specific pty functions (`openpty`, `ioctl`, etc.)

2. **SeshanTerminal** (Swift Executable)
   - SwiftUI app entry point (`SeshanTerminalApp`)
   - Terminal UI view (`ContentView`)
   - Observable view model (`TerminalViewModel`)
   - NIO server (`LocalServer`)
   - HTTP handler for static files (`HTTPHandler`)
   - WebSocket PTY bridge (`WebSocketPtyHandler`)

### Data Flow

```
User Input (SwiftUI) → TerminalViewModel.send() → Darwin.write() → PTY Master FD
PTY → Darwin.read() → DispatchSourceRead → TerminalViewModel.output → UI Update
WebSocket Client → WebSocketPtyHandler.channelRead() → PTY Master FD
PTY → WebSocketPtyHandler.spawnPTYAndStartReading() → WebSocket Frame → Client
```

## Requirements

- macOS 13.0+
- Swift 5.9+
- Xcode 15+ (for development)

## Building

```bash
swift build
```

## Running

```bash
.build/debug/SeshanTerminal
```

Or from Xcode:
```bash
open -a Xcode .
```

The app opens a window and starts a local server on `http://127.0.0.1:8080`.

## Project Structure

```
SeshanTerminal/
├── Package.swift                          # Swift Package manifest
├── README.md                              # This file
├── .gitignore                             # Git ignore rules
├── SeshanTerminal/
│   ├── Bridging-Header.h                  # C header bridge
│   ├── Sources/
│   │   ├── SeshanTerminalApp.swift        # @main app entry point
│   │   ├── ContentView.swift              # SwiftUI terminal view
│   │   ├── TerminalViewModel.swift        # MVVM observable state
│   │   ├── LocalServer.swift              # NIO server bootstrap
│   │   ├── HTTPStaticFileHandler.swift    # HTTP handler for files
│   │   ├── WebSocketHandler.swift         # WebSocket PTY bridge
│   │   ├── PtyBridge/
│   │   │   ├── PtyBridge.c                # C implementation
│   │   │   └── include/
│   │   │       ├── PtyBridge.h            # C header
│   │   │       └── module.modulemap       # Module mapping
│   │   └── Bridging-Header.h              # Swift↔C bridge
│   └── Web/
│       ├── index.html                     # Frontend HTML
│       ├── xterm.css                      # Terminal styling
│       └── xterm.js                       # xterm.js library
└── LICENSE                                # License file
```

## Implementation Details

### PTY Management

- Uses `openpty()` to create pseudo-terminal pairs
- `spawn_pty()` forks a child process and redirects stdio to the slave terminal
- Parent process monitors master FD with `DispatchSourceRead` for async I/O
- Supports multiple concurrent PTY connections (WebSocket clients)

### Networking

- **HTTP**: Serves static files (index.html, xterm assets) on port 8080
- **WebSocket**: Upgrades HTTP connections for bidirectional PTY communication
- **Server**: `MultiThreadedEventLoopGroup` handles concurrent connections

### Memory & Error Handling

- Proper file descriptor cleanup with `Darwin.close()`
- Process termination with `Darwin.kill()` on disconnect
- DispatchSource cancellation handlers for resource cleanup
- Non-blocking I/O with `fcntl(F_SETFL, O_NONBLOCK)`

## Notes

- The app starts a Python 3 REPL in the SwiftUI view by default
- WebSocket handler spawns a `/bin/zsh` shell for browser connections
- Both implementations use identical `spawn_pty()` C function via bridging
- VS Code editor may show false "module not found" warnings despite successful builds
