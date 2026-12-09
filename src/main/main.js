'use strict';

const { app, BrowserWindow, ipcMain, Menu, dialog, shell, clipboard, nativeTheme } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { execFile } = require('child_process');
const pty = require('node-pty');
const { SettingsStore, sanitizeTheme } = require('./settings');

const isMac = process.platform === 'darwin';

// ---------------------------------------------------------------------------
// Single instance: launching the app again opens a new window instead.
// ---------------------------------------------------------------------------
if (!app.requestSingleInstanceLock()) {
  app.quit();
  process.exit(0);
}

let store;
const windows = new Set();

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function isLight(hex) {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 > 0.6;
}

function expandHome(p) {
  if (!p) return p;
  if (p === '~') return os.homedir();
  if (p.startsWith('~/')) return path.join(os.homedir(), p.slice(2));
  return p;
}

function isDir(p) {
  try { return fs.statSync(p).isDirectory(); } catch { return false; }
}

function isExecutableFile(p) {
  try {
    fs.accessSync(p, fs.constants.X_OK);
    return fs.statSync(p).isFile();
  } catch { return false; }
}

function loginShell() {
  try { return os.userInfo().shell; } catch { return null; }
}

function resolveShell(configured) {
  const candidates = [expandHome(configured), process.env.SHELL, loginShell(), '/bin/zsh', '/bin/bash', '/bin/sh'];
  for (const c of candidates) {
    if (c && path.isAbsolute(c) && isExecutableFile(c)) return c;
  }
  return '/bin/sh';
}

function parseArgs(s) {
  const out = [];
  const re = /"([^"]*)"|'([^']*)'|(\S+)/g;
  let m;
  while ((m = re.exec(s || ''))) out.push(m[1] ?? m[2] ?? m[3]);
  return out;
}

function shellEnv() {
  const env = { ...process.env };
  for (const k of ['ELECTRON_RUN_AS_NODE', 'ELECTRON_NO_ATTACH_CONSOLE', 'ELECTRON_ENABLE_LOGGING', 'GOOGLE_API_KEY']) delete env[k];
  env.TERM = 'xterm-256color';
  env.COLORTERM = 'truecolor';
  env.TERM_PROGRAM = 'PrismTerminal';
  env.TERM_PROGRAM_VERSION = app.getVersion();
  if (!env.LANG) {
    // Apps launched from Finder don't inherit a locale; without one, shells mangle UTF-8.
    const loc = app.getLocale();
    env.LANG = /^[a-z]{2}-[A-Z]{2}$/.test(loc) ? `${loc.replace('-', '_')}.UTF-8` : 'en_US.UTF-8';
  }
  return env;
}

// ---------------------------------------------------------------------------
// PTY management (with simple flow control so `yes` or a huge `cat`
// can't flood the renderer).
// ---------------------------------------------------------------------------
const ptys = new Map(); // id -> { proc, owner, buffer, timer, unacked, paused }
const trackedContents = new Set();
let nextPtyId = 1;
const HIGH_WATER = 200_000;
const LOW_WATER = 20_000;

function flush(id) {
  const p = ptys.get(id);
  if (!p) return;
  p.timer = null;
  if (!p.buffer) return;
  const data = p.buffer;
  p.buffer = '';
  if (!p.owner.isDestroyed()) p.owner.send('pty:data', id, data);
  p.unacked += data.length;
  if (!p.paused && p.unacked > HIGH_WATER) {
    p.paused = true;
    try { p.proc.pause(); } catch { /* ignore */ }
  }
}

function trackContents(wc) {
  if (trackedContents.has(wc.id)) return;
  trackedContents.add(wc.id);
  const wcId = wc.id;
  wc.once('destroyed', () => {
    trackedContents.delete(wcId);
    for (const [id, p] of ptys) {
      if (p.ownerId === wcId) {
        try { p.proc.kill(); } catch { /* ignore */ }
        ptys.delete(id);
      }
    }
  });
}

function ownedPty(event, id) {
  const p = ptys.get(id);
  return p && p.ownerId === event.sender.id ? p : null;
}

ipcMain.handle('pty:spawn', (event, opts = {}) => {
  const s = store.get();
  const file = resolveShell(s.shell.path);
  const args = parseArgs(s.shell.args);
  let cwd = [opts.cwd, expandHome(s.shell.cwd), os.homedir()].find((d) => d && path.isAbsolute(d) && isDir(d)) || os.homedir();
  const cols = Math.max(2, Math.floor(opts.cols) || 80);
  const rows = Math.max(1, Math.floor(opts.rows) || 24);

  const proc = pty.spawn(file, args, { name: 'xterm-256color', cols, rows, cwd, env: shellEnv() });
  const id = nextPtyId++;
  const wc = event.sender;
  trackContents(wc);
  const entry = { proc, owner: wc, ownerId: wc.id, buffer: '', timer: null, unacked: 0, paused: false };
  ptys.set(id, entry);

  proc.onData((data) => {
    entry.buffer += data;
    if (!entry.timer) entry.timer = setTimeout(() => flush(id), 4);
  });
  proc.onExit(({ exitCode, signal }) => {
    if (entry.timer) clearTimeout(entry.timer);
    flush(id);
    ptys.delete(id);
    if (!wc.isDestroyed()) wc.send('pty:exit', id, exitCode, signal);
  });

  return { id, pid: proc.pid, shell: path.basename(file) };
});

ipcMain.on('pty:write', (event, id, data) => {
  const p = ownedPty(event, id);
  if (p && typeof data === 'string') p.proc.write(data);
});

ipcMain.on('pty:ack', (event, id, n) => {
  const p = ownedPty(event, id);
  if (!p) return;
  p.unacked = Math.max(0, p.unacked - (Number(n) || 0));
  if (p.paused && p.unacked < LOW_WATER) {
    p.paused = false;
    try { p.proc.resume(); } catch { /* ignore */ }
  }
});

ipcMain.on('pty:resize', (event, id, cols, rows) => {
  const p = ownedPty(event, id);
  if (!p) return;
  try { p.proc.resize(Math.max(2, cols | 0), Math.max(1, rows | 0)); } catch { /* exited */ }
});

ipcMain.on('pty:kill', (event, id) => {
  const p = ownedPty(event, id);
  if (p) try { p.proc.kill(); } catch { /* ignore */ }
});

ipcMain.handle('pty:process', (event, id) => {
  const p = ownedPty(event, id);
  if (!p) return null;
  try { return p.proc.process; } catch { return null; }
});

// Working directory of a shell, so splits and new tabs can start where you are.
ipcMain.handle('pty:cwd', (event, id) => {
  const p = ownedPty(event, id);
  if (!p) return null;
  const pid = p.proc.pid;
  if (process.platform === 'linux') {
    try { return fs.readlinkSync(`/proc/${pid}/cwd`); } catch { return null; }
  }
  if (!isMac) return null;
  return new Promise((resolve) => {
    execFile('/usr/sbin/lsof', ['-a', '-d', 'cwd', '-p', String(pid), '-Fn'], { timeout: 1500 }, (err, stdout) => {
      if (err) return resolve(null);
      const line = stdout.split('\n').find((l) => l.startsWith('n'));
      resolve(line ? line.slice(1) : null);
    });
  });
});

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------
function applyAppearance(win, theme) {
  if (win.isDestroyed()) return;
  if (isMac) win.setVibrancy(theme.blur ? 'under-window' : null);
  win.setOpacity(theme.windowOpacity);
}

function applyAppearanceAll() {
  const theme = store.get().theme;
  nativeTheme.themeSource = isLight(theme.primary) ? 'light' : 'dark';
  for (const w of windows) applyAppearance(w, theme);
}

function broadcast(channel, payload, except) {
  for (const w of windows) {
    if (!w.isDestroyed() && w.webContents !== except) w.webContents.send(channel, payload);
  }
}

ipcMain.handle('app:info', () => ({
  platform: process.platform,
  version: app.getVersion(),
  home: os.homedir(),
  shell: resolveShell(store.get().shell.path)
}));

ipcMain.handle('settings:get', () => store.get());

ipcMain.handle('settings:update', (event, patch) => {
  const before = store.get().theme;
  const next = store.update(patch);
  const t = next.theme;
  if (t.blur !== before.blur || t.windowOpacity !== before.windowOpacity || t.primary !== before.primary) {
    applyAppearanceAll();
  }
  broadcast('settings:changed', next, event.sender);
  return next;
});

ipcMain.handle('settings:reset', () => {
  const next = store.reset();
  applyAppearanceAll();
  broadcast('settings:changed', next);
  return next;
});

ipcMain.handle('theme:export', async (event, theme) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  const clean = sanitizeTheme(theme);
  const safeName = clean.name.replace(/[^\w\- ]+/g, '').trim() || 'theme';
  const { canceled, filePath } = await dialog.showSaveDialog(win, {
    title: 'Export Theme',
    defaultPath: path.join(app.getPath('documents'), `${safeName}.prism-theme.json`),
    filters: [{ name: 'Prism Theme', extensions: ['json'] }]
  });
  if (canceled || !filePath) return false;
  fs.writeFileSync(filePath, JSON.stringify(clean, null, 2));
  return true;
});

ipcMain.handle('theme:import', async (event) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  const { canceled, filePaths } = await dialog.showOpenDialog(win, {
    title: 'Import Theme',
    properties: ['openFile'],
    filters: [{ name: 'Prism Theme', extensions: ['json'] }]
  });
  if (canceled || !filePaths.length) return null;
  try {
    const raw = JSON.parse(fs.readFileSync(filePaths[0], 'utf8'));
    return sanitizeTheme(raw.theme || raw);
  } catch (err) {
    dialog.showMessageBox(win, { type: 'error', message: 'That file is not a valid theme.', detail: String(err.message || err) });
    return null;
  }
});

// ---------------------------------------------------------------------------
// Misc renderer services
// ---------------------------------------------------------------------------
ipcMain.handle('clipboard:read', () => clipboard.readText());
ipcMain.on('clipboard:write', (_e, text) => { if (typeof text === 'string') clipboard.writeText(text); });

ipcMain.on('open-external', (_e, url) => {
  try {
    const u = new URL(url);
    if (['http:', 'https:', 'mailto:'].includes(u.protocol)) shell.openExternal(u.toString());
  } catch { /* ignore bad urls */ }
});

ipcMain.on('edit:native', (event, cmd) => {
  if (['copy', 'cut', 'paste', 'selectAll', 'undo', 'redo'].includes(cmd)) event.sender[cmd]();
});

ipcMain.on('context-menu', (event, { hasSelection } = {}) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  const act = (action, arg) => () => event.sender.send('menu', action, arg);
  Menu.buildFromTemplate([
    { label: 'Copy', enabled: !!hasSelection, click: act('edit', 'copy') },
    { label: 'Paste', click: act('edit', 'paste') },
    { label: 'Select All', click: act('edit', 'selectAll') },
    { type: 'separator' },
    { label: 'Find…', click: act('find') },
    { label: 'Clear Terminal', click: act('clear') },
    { type: 'separator' },
    { label: 'Split Pane', click: act('split') },
    { label: 'New Tab', click: act('new-tab') },
    { label: 'Close Pane', click: act('close-pane') },
    { type: 'separator' },
    { label: 'Appearance & Settings…', click: act('toggle-settings') }
  ]).popup({ window: win });
});

ipcMain.on('window:new', () => createWindow());
ipcMain.on('window:close', (event) => {
  const w = BrowserWindow.fromWebContents(event.sender);
  if (w) w.close();
});

// ---------------------------------------------------------------------------
// Windows
// ---------------------------------------------------------------------------
function createWindow() {
  const s = store.get();
  const last = BrowserWindow.getFocusedWindow();
  const bounds = { width: s.window.width, height: s.window.height };
  if (last) {
    const b = last.getBounds();
    bounds.x = b.x + 26;
    bounds.y = b.y + 26;
  } else if (Number.isFinite(s.window.x)) {
    bounds.x = s.window.x;
    bounds.y = s.window.y;
  }

  const win = new BrowserWindow({
    ...bounds,
    minWidth: 420,
    minHeight: 260,
    show: false,
    transparent: true,
    backgroundColor: '#00000000',
    titleBarStyle: isMac ? 'hiddenInset' : 'default',
    trafficLightPosition: { x: 14, y: 12 },
    vibrancy: isMac && s.theme.blur ? 'under-window' : undefined,
    visualEffectState: 'active',
    hasShadow: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      backgroundThrottling: false
    }
  });

  windows.add(win);
  applyAppearance(win, s.theme);

  // Never let the window navigate away from the app; open links in the browser.
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.setWindowOpenHandler(({ url }) => {
    try {
      const u = new URL(url);
      if (['http:', 'https:'].includes(u.protocol)) shell.openExternal(url);
    } catch { /* ignore */ }
    return { action: 'deny' };
  });

  win.once('ready-to-show', () => win.show());
  win.on('close', () => {
    const b = win.getNormalBounds();
    store.update({ window: { width: b.width, height: b.height, x: b.x, y: b.y } });
  });
  win.on('closed', () => windows.delete(win));
  win.on('enter-full-screen', () => win.webContents.send('menu', 'fullscreen', true));
  win.on('leave-full-screen', () => win.webContents.send('menu', 'fullscreen', false));

  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
  return win;
}

function send(action, arg) {
  const w = BrowserWindow.getFocusedWindow();
  if (w) w.webContents.send('menu', action, arg);
  else if (action === 'new-tab' || action === 'new-window') createWindow();
}

function buildMenu() {
  const tabItems = [];
  for (let i = 1; i <= 9; i++) {
    tabItems.push({
      label: `Tab ${i}`,
      accelerator: `CmdOrCtrl+${i}`,
      visible: false,
      acceleratorWorksWhenHidden: true,
      click: () => send('select-tab', i - 1)
    });
  }

  const template = [
    ...(isMac ? [{
      label: app.name,
      submenu: [
        { role: 'about' },
        { type: 'separator' },
        { label: 'Settings…', accelerator: 'Cmd+,', click: () => send('toggle-settings') },
        { type: 'separator' },
        { role: 'services' },
        { type: 'separator' },
        { role: 'hide' },
        { role: 'hideOthers' },
        { role: 'unhide' },
        { type: 'separator' },
        { role: 'quit' }
      ]
    }] : []),
    {
      label: 'Shell',
      submenu: [
        { label: 'New Window', accelerator: 'CmdOrCtrl+N', click: () => createWindow() },
        { label: 'New Tab', accelerator: 'CmdOrCtrl+T', click: () => send('new-tab') },
        { label: 'Split Pane', accelerator: 'CmdOrCtrl+D', click: () => send('split') },
        { type: 'separator' },
        { label: 'Close Pane', accelerator: 'CmdOrCtrl+W', click: () => send('close-pane') },
        { label: 'Close Tab', accelerator: 'CmdOrCtrl+Alt+W', click: () => send('close-tab') },
        { label: 'Close Window', accelerator: 'CmdOrCtrl+Shift+W', click: () => BrowserWindow.getFocusedWindow()?.close() },
        ...(isMac ? [] : [{ type: 'separator' }, { label: 'Settings…', accelerator: 'Ctrl+,', click: () => send('toggle-settings') }, { role: 'quit' }])
      ]
    },
    {
      label: 'Edit',
      submenu: [
        { label: 'Undo', accelerator: 'CmdOrCtrl+Z', click: () => send('edit', 'undo') },
        { label: 'Redo', accelerator: 'Shift+CmdOrCtrl+Z', click: () => send('edit', 'redo') },
        { type: 'separator' },
        { label: 'Cut', accelerator: 'CmdOrCtrl+X', click: () => send('edit', 'cut') },
        { label: 'Copy', accelerator: 'CmdOrCtrl+C', click: () => send('edit', 'copy') },
        { label: 'Paste', accelerator: 'CmdOrCtrl+V', click: () => send('edit', 'paste') },
        { label: 'Select All', accelerator: 'CmdOrCtrl+A', click: () => send('edit', 'selectAll') },
        { type: 'separator' },
        { label: 'Find…', accelerator: 'CmdOrCtrl+F', click: () => send('find') },
        { label: 'Clear Terminal', accelerator: 'CmdOrCtrl+K', click: () => send('clear') }
      ]
    },
    {
      label: 'View',
      submenu: [
        { label: 'Bigger Text', accelerator: 'CmdOrCtrl+=', click: () => send('font-size', 1) },
        { label: 'Smaller Text', accelerator: 'CmdOrCtrl+-', click: () => send('font-size', -1) },
        { label: 'Default Text Size', accelerator: 'CmdOrCtrl+0', click: () => send('font-size', 0) },
        { type: 'separator' },
        { role: 'togglefullscreen' },
        { type: 'separator' },
        { label: 'Developer Tools', accelerator: isMac ? 'Alt+Cmd+I' : 'Ctrl+Shift+I', click: () => BrowserWindow.getFocusedWindow()?.webContents.toggleDevTools() }
      ]
    },
    {
      label: 'Window',
      submenu: [
        { role: 'minimize' },
        { role: 'zoom' },
        { type: 'separator' },
        { label: 'Previous Tab', accelerator: 'CmdOrCtrl+Shift+[', click: () => send('prev-tab') },
        { label: 'Next Tab', accelerator: 'CmdOrCtrl+Shift+]', click: () => send('next-tab') },
        { label: 'Previous Pane', accelerator: 'CmdOrCtrl+[', click: () => send('prev-pane') },
        { label: 'Next Pane', accelerator: 'CmdOrCtrl+]', click: () => send('next-pane') },
        ...tabItems,
        ...(isMac ? [{ type: 'separator' }, { role: 'front' }] : [])
      ]
    }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// ---------------------------------------------------------------------------
// App lifecycle
// ---------------------------------------------------------------------------
app.on('second-instance', () => createWindow());

app.whenReady().then(() => {
  store = new SettingsStore(app.getPath('userData'));
  nativeTheme.themeSource = isLight(store.get().theme.primary) ? 'light' : 'dark';
  app.setAboutPanelOptions({
    applicationName: 'Prism Terminal',
    applicationVersion: app.getVersion(),
    copyright: 'MIT License'
  });
  buildMenu();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (!isMac) app.quit();
});
