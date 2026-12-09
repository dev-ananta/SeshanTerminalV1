# Prism Terminal

A themeable macOS terminal built like the integrated terminal in VS Code (the same xterm.js and node-pty stack) and packaged as a `.dmg` by GitHub Actions. **It needs no administrator rights** to install, run or update.

![icon](build/icon.png)

## Features

- **Live theme editor** (⌘,): pick primary, secondary and accent colours, text, cursor and selection colours, and the full 16-colour ANSI palette. Changes show up as you drag.
- **Transparency controls**: background opacity (text stays crisp), tab-bar and panel opacity, whole-window opacity, and an optional macOS frosted-glass blur.
- **8 built-in presets**: Prism Night, Glass, Ember, Forest, Ocean, Rose, Paper (light) and Mono. You can also export and import themes as `.json` files.
- **Tabs and split panes**, like VS Code. Drag tabs to reorder them and drag dividers to resize panes (double-click a divider to even them out). New tabs and splits open in your current folder.
- Tab titles show the running program (`vim`, `node`, `ssh`…).
- Find in scrollback (⌘F), with match case and regex options.
- ⌘-click opens links. Copy-on-select is optional.
- Mac editing keys: ⌥←/→ jump by word, ⌘←/→ go to the start or end of the line, ⌥⌫ deletes a word, ⌘⌫ deletes the line.
- Fonts, size, line height, letter spacing, weight, padding, cursor style and blink, scrollback, minimum contrast, shell program, arguments and start folder can all be changed.
- Flow control keeps huge outputs (`yes`, `cat bigfile`) from freezing the window.

### Keyboard shortcuts

| Action | Shortcut |
| --- | --- |
| New tab / new window | ⌘T / ⌘N |
| Split pane | ⌘D |
| Close pane / tab / window | ⌘W / ⌥⌘W / ⇧⌘W |
| Next / previous tab | ⇧⌘] / ⇧⌘[ |
| Next / previous pane | ⌘] / ⌘[ |
| Go to tab 1–8, last tab | ⌘1 … ⌘8, ⌘9 |
| Find | ⌘F |
| Clear | ⌘K |
| Bigger / smaller / default text | ⌘= / ⌘- / ⌘0 |
| Appearance & settings | ⌘, |

## Getting the DMG from GitHub Actions

1. Push this folder to a GitHub repository. The workflow is at `.github/workflows/build-macos.yml`.
2. Each push to `main` (or a manual run from **Actions → Build macOS DMG → Run workflow**) builds two DMGs:
   - `Prism-Terminal-<version>-arm64.dmg` for Apple Silicon, built on `macos-15`
   - `Prism-Terminal-<version>-x64.dmg` for Intel, built on `macos-15-intel`

   You can download them from the run's **Artifacts** section.
3. Pushing a tag such as `v1.0.0` also publishes both DMGs to a **GitHub Release**:
   ```sh
   git tag v1.0.0 && git push origin v1.0.0
   ```

Each build is ad-hoc signed, which needs no Apple Developer account. Before the DMG is made, CI checks that the packaged app can start a shell. If that check fails, the build fails.

## Installing without admin rights

The DMG includes a step-by-step guide (`How to install (no admin needed).txt`). In short:

1. Drag **Prism Terminal** into `~/Applications`, the Applications folder in your home folder. If you don't have one, create it. You don't need the system-wide `/Applications` folder.
2. The app isn't notarized, so clear the download flag once. Run this in the built-in Terminal app (no `sudo` needed):
   ```sh
   xattr -dr com.apple.quarantine ~/Applications/"Prism Terminal.app"
   ```
   Or use **System Settings → Privacy & Security → Open Anyway**.

Tip: if you download the DMG with `curl` or `gh run download` instead of a browser, macOS doesn't flag it, so you can skip step 2.

The app never asks for elevated privileges:

- Settings are saved to `~/Library/Application Support/Prism Terminal/settings.json`.
- Shells run as you, in your home folder.
- It installs no helper tools, launch daemons or kernel extensions.

macOS may ask whether the app can access Desktop, Documents or Downloads when a command touches them. Those are per-user consent prompts, not admin prompts.

## Developing locally

You need Node.js 20 or newer. On a Mac without admin rights, you can install Node into your home folder with [nvm](https://github.com/nvm-sh/nvm) or `fnm`.

```sh
npm install        # also fixes node-pty's helper permissions
npm start          # run the app
npm run dist:mac   # build dist/Prism-Terminal-<version>-<arch>.dmg on a Mac
```

## Project layout

```
src/main/main.js        windows, menus, shells (node-pty), settings IPC
src/main/preload.js     the narrow, sandboxed bridge exposed to the page
src/main/settings.js    defaults, validation, saving to Application Support
src/renderer/app.js     tabs, split panes, xterm.js, find bar, theme editor
src/renderer/themes.js  built-in presets (add your own here)
src/renderer/styles.css all colours come from CSS variables set by the theme
scripts/package-dmg.sh  ad-hoc signing, PTY smoke test, DMG creation
.github/workflows/      CI that builds and releases the DMGs
```

### Changing the name or adding presets

- **Rename the app**: change `productName` in `package.json` (in both places) and `appId` under `build`.
- **Add a preset**: copy an entry in `src/renderer/themes.js`. Every colour is a `#rrggbb` hex value.

## Security

The page runs with `contextIsolation`, `sandbox`, no Node integration and a strict Content Security Policy. It can only reach the system through the small API in `preload.js`. Links open in your default browser only if they are `http`, `https` or `mailto`.

## License

MIT
