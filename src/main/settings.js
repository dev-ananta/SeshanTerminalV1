'use strict';

/*
 * Settings live in the user's own Application Support folder
 * (~/Library/Application Support/Prism Terminal/settings.json on macOS),
 * so reading and writing them never needs administrator rights.
 */

const fs = require('fs');
const path = require('path');
const { THEMES } = require('../renderer/themes.js');

const HEX = /^#[0-9a-fA-F]{6}$/;

function clone(v) {
  return JSON.parse(JSON.stringify(v));
}

const DEFAULTS = Object.freeze({
  version: 1,
  theme: clone(THEMES[0]),
  terminal: {
    fontFamily: 'Menlo, "SF Mono", Monaco, "Cascadia Mono", monospace',
    fontSize: 13,
    lineHeight: 1.2,
    letterSpacing: 0,
    fontWeight: 'normal',
    fontWeightBold: 'bold',
    cursorStyle: 'bar',
    cursorBlink: true,
    scrollback: 10000,
    padding: 10,
    copyOnSelect: false,
    macOptionIsMeta: false,
    naturalTextEditing: true,
    minimumContrastRatio: 1
  },
  shell: {
    path: '',          // '' = the user's login shell
    args: '-l',        // start as a login shell, like VS Code does on macOS
    cwd: ''            // '' = home folder
  },
  window: {
    width: 960,
    height: 620
  }
});

function clamp(n, min, max, fallback) {
  const x = Number(n);
  if (!Number.isFinite(x)) return fallback;
  return Math.min(max, Math.max(min, x));
}

function color(v, fallback) {
  return typeof v === 'string' && HEX.test(v) ? v.toLowerCase() : fallback;
}

function optionalColor(v) {
  return typeof v === 'string' && HEX.test(v) ? v.toLowerCase() : '';
}

function str(v, fallback, max = 400) {
  return typeof v === 'string' ? v.slice(0, max) : fallback;
}

function oneOf(v, list, fallback) {
  return list.includes(v) ? v : fallback;
}

/** Validates a theme object, filling anything missing from `base`. */
function sanitizeTheme(t, base = DEFAULTS.theme) {
  t = t && typeof t === 'object' ? t : {};
  const ansi = Array.isArray(t.ansi) ? t.ansi : [];
  return {
    name: str(t.name, base.name, 60) || 'Custom',
    primary: color(t.primary, base.primary),
    secondary: color(t.secondary, base.secondary),
    accent: color(t.accent, base.accent),
    foreground: color(t.foreground, base.foreground),
    cursor: t.cursor === undefined ? base.cursor : optionalColor(t.cursor),
    selection: t.selection === undefined ? base.selection : optionalColor(t.selection),
    backgroundOpacity: clamp(t.backgroundOpacity, 0.1, 1, base.backgroundOpacity),
    chromeOpacity: clamp(t.chromeOpacity, 0.1, 1, base.chromeOpacity),
    windowOpacity: clamp(t.windowOpacity, 0.3, 1, base.windowOpacity),
    blur: typeof t.blur === 'boolean' ? t.blur : base.blur,
    ansi: base.ansi.map((c, i) => color(ansi[i], c))
  };
}

function sanitize(s) {
  s = s && typeof s === 'object' ? s : {};
  const d = DEFAULTS;
  const term = s.terminal || {};
  const sh = s.shell || {};
  const win = s.window || {};
  const weights = ['normal', 'bold', '100', '200', '300', '400', '500', '600', '700', '800', '900'];
  return {
    version: 1,
    theme: sanitizeTheme(s.theme, d.theme),
    terminal: {
      fontFamily: str(term.fontFamily, d.terminal.fontFamily, 300) || d.terminal.fontFamily,
      fontSize: clamp(term.fontSize, 8, 40, d.terminal.fontSize),
      lineHeight: clamp(term.lineHeight, 1, 2.5, d.terminal.lineHeight),
      letterSpacing: clamp(term.letterSpacing, -2, 10, d.terminal.letterSpacing),
      fontWeight: oneOf(String(term.fontWeight), weights, d.terminal.fontWeight),
      fontWeightBold: oneOf(String(term.fontWeightBold), weights, d.terminal.fontWeightBold),
      cursorStyle: oneOf(term.cursorStyle, ['block', 'underline', 'bar'], d.terminal.cursorStyle),
      cursorBlink: typeof term.cursorBlink === 'boolean' ? term.cursorBlink : d.terminal.cursorBlink,
      scrollback: Math.round(clamp(term.scrollback, 100, 200000, d.terminal.scrollback)),
      padding: Math.round(clamp(term.padding, 0, 48, d.terminal.padding)),
      copyOnSelect: typeof term.copyOnSelect === 'boolean' ? term.copyOnSelect : d.terminal.copyOnSelect,
      macOptionIsMeta: typeof term.macOptionIsMeta === 'boolean' ? term.macOptionIsMeta : d.terminal.macOptionIsMeta,
      naturalTextEditing: typeof term.naturalTextEditing === 'boolean' ? term.naturalTextEditing : d.terminal.naturalTextEditing,
      minimumContrastRatio: clamp(term.minimumContrastRatio, 1, 21, d.terminal.minimumContrastRatio)
    },
    shell: {
      path: str(sh.path, d.shell.path, 1024).trim(),
      args: str(sh.args, d.shell.args, 1024),
      cwd: str(sh.cwd, d.shell.cwd, 1024).trim()
    },
    window: {
      width: Math.round(clamp(win.width, 400, 10000, d.window.width)),
      height: Math.round(clamp(win.height, 260, 10000, d.window.height)),
      ...(Number.isFinite(win.x) && Number.isFinite(win.y) ? { x: Math.round(win.x), y: Math.round(win.y) } : {})
    }
  };
}

function isPlainObject(v) {
  return v && typeof v === 'object' && !Array.isArray(v);
}

function deepMerge(target, patch) {
  const out = Array.isArray(target) ? target.slice() : { ...target };
  for (const [k, v] of Object.entries(patch || {})) {
    out[k] = isPlainObject(v) && isPlainObject(out[k]) ? deepMerge(out[k], v) : v;
  }
  return out;
}

class SettingsStore {
  constructor(dir) {
    this.file = path.join(dir, 'settings.json');
    this.data = sanitize(this._read());
  }

  _read() {
    try {
      return JSON.parse(fs.readFileSync(this.file, 'utf8'));
    } catch {
      return clone(DEFAULTS);
    }
  }

  get() {
    return clone(this.data);
  }

  update(patch) {
    this.data = sanitize(deepMerge(this.data, patch));
    this._write();
    return this.get();
  }

  reset() {
    const win = this.data.window;
    this.data = sanitize({ ...clone(DEFAULTS), window: win });
    this._write();
    return this.get();
  }

  _write() {
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      const tmp = this.file + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2));
      fs.renameSync(tmp, this.file);
    } catch (err) {
      console.error('Could not save settings:', err);
    }
  }
}

module.exports = { SettingsStore, sanitizeTheme, DEFAULTS };
