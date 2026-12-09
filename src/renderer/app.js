/* Prism Terminal – renderer.
 * Tabs → panes (split side by side) → one xterm.js terminal + one shell each.
 * Everything visual is driven by `settings.theme`, edited live in the drawer.
 */
(function () {
  'use strict';

  const api = window.prism;
  const { THEMES, ANSI_NAMES } = window.PRISM_THEMES;
  const { Terminal } = window;
  const { FitAddon } = window.FitAddon;
  const { SearchAddon } = window.SearchAddon;
  const { WebLinksAddon } = window.WebLinksAddon;
  const { Unicode11Addon } = window.Unicode11Addon;

  const $ = (sel) => document.querySelector(sel);
  const DEFAULT_FONT_SIZE = 13;

  let settings = null;
  let info = { platform: 'darwin', home: '' };
  let isMac = true;
  const tabs = [];
  let activeTab = null;
  const panesByPty = new Map();
  const earlyData = new Map(); // pty output that arrives before its pane registers

  // ======================================================================
  // Colour helpers
  // ======================================================================
  function rgb(hex) {
    const n = parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function withAlpha(hex, a) {
    return hex + Math.round(Math.max(0, Math.min(1, a)) * 255).toString(16).padStart(2, '0');
  }
  function luminance(hex) {
    const [r, g, b] = rgb(hex).map((v) => {
      v /= 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  function readableOn(hex) {
    return luminance(hex) > 0.4 ? '#111111' : '#ffffff';
  }
  function chromeText(theme) {
    // Text on the secondary colour: use the theme foreground unless it lacks contrast.
    const l1 = luminance(theme.secondary), l2 = luminance(theme.foreground);
    const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    return ratio >= 3 ? theme.foreground : readableOn(theme.secondary);
  }

  function xtermTheme(t) {
    const sel = t.selection || t.accent;
    const a = t.ansi;
    return {
      // Fully transparent background, but keeping the primary hue so that
      // reverse-video text (which uses the opaque background) stays readable.
      background: withAlpha(t.primary, 0),
      foreground: t.foreground,
      cursor: t.cursor || t.accent,
      cursorAccent: t.primary,
      selectionBackground: withAlpha(sel, 0.35),
      selectionInactiveBackground: withAlpha(sel, 0.2),
      scrollbarSliderBackground: withAlpha(t.accent, 0.22),
      scrollbarSliderHoverBackground: withAlpha(t.accent, 0.4),
      scrollbarSliderActiveBackground: withAlpha(t.accent, 0.55),
      overviewRulerBorder: '#00000000',
      black: a[0], red: a[1], green: a[2], yellow: a[3],
      blue: a[4], magenta: a[5], cyan: a[6], white: a[7],
      brightBlack: a[8], brightRed: a[9], brightGreen: a[10], brightYellow: a[11],
      brightBlue: a[12], brightMagenta: a[13], brightCyan: a[14], brightWhite: a[15]
    };
  }

  function termOptions() {
    const t = settings.terminal;
    return {
      theme: xtermTheme(settings.theme),
      fontFamily: t.fontFamily,
      fontSize: t.fontSize,
      lineHeight: t.lineHeight,
      letterSpacing: t.letterSpacing,
      fontWeight: t.fontWeight,
      fontWeightBold: t.fontWeightBold,
      cursorStyle: t.cursorStyle,
      cursorBlink: t.cursorBlink,
      cursorInactiveStyle: 'outline',
      scrollback: t.scrollback,
      macOptionIsMeta: t.macOptionIsMeta,
      macOptionClickForcesSelection: true,
      minimumContrastRatio: t.minimumContrastRatio,
      drawBoldTextInBrightColors: true,
      rightClickSelectsWord: false
    };
  }

  function applyAppearance() {
    const t = settings.theme;
    const s = document.documentElement.style;
    s.setProperty('--primary-rgb', rgb(t.primary).join(', '));
    s.setProperty('--secondary-rgb', rgb(t.secondary).join(', '));
    s.setProperty('--accent', t.accent);
    s.setProperty('--accent-rgb', rgb(t.accent).join(', '));
    s.setProperty('--on-accent', readableOn(t.accent));
    s.setProperty('--fg', t.foreground);
    s.setProperty('--fg-rgb', rgb(t.foreground).join(', '));
    s.setProperty('--chrome-fg-rgb', rgb(chromeText(t)).join(', '));
    s.setProperty('--bg-opacity', String(t.backgroundOpacity));
    s.setProperty('--chrome-opacity', String(t.chromeOpacity));
    s.setProperty('--pad', settings.terminal.padding + 'px');

    const opts = termOptions();
    for (const tab of tabs) {
      for (const pane of tab.panes) {
        for (const [k, v] of Object.entries(opts)) {
          if (k === 'theme' || pane.term.options[k] !== v) pane.term.options[k] = v;
        }
      }
    }
    requestAnimationFrame(() => activeTab && activeTab.fitAll());
  }

  // ======================================================================
  // Saving (debounced; main validates and stores in Application Support)
  // ======================================================================
  let saveTimer = null;
  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      api.settings.update({ theme: settings.theme, terminal: settings.terminal, shell: settings.shell });
    }, 200);
  }

  function toast(msg) {
    const el = $('#toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toast.t);
    toast.t = setTimeout(() => el.classList.remove('show'), 1800);
  }

  // ======================================================================
  // Pane = one terminal + one shell
  // ======================================================================
  class Pane {
    constructor(tab) {
      this.tab = tab;
      this.weight = 1;
      this.ptyId = null;
      this.oscTitle = '';
      this.procName = '';
      this.exited = false;

      this.el = document.createElement('div');
      this.el.className = 'pane';
      this.host = document.createElement('div');
      this.host.className = 'term-host';
      this.el.appendChild(this.host);

      this.term = new Terminal({ ...termOptions(), allowTransparency: true, allowProposedApi: true });
      this.fit = new FitAddon();
      this.search = new SearchAddon();
      this.term.loadAddon(this.fit);
      this.term.loadAddon(this.search);
      this.term.loadAddon(new Unicode11Addon());
      this.term.loadAddon(new WebLinksAddon((event, uri) => {
        // Like VS Code: ⌘-click (Ctrl-click elsewhere) opens links.
        if (isMac ? event.metaKey : event.ctrlKey) api.openExternal(uri);
      }));

      this.el.addEventListener('mousedown', () => this.tab.setFocused(this));
    }

    async start(cwd) {
      this.term.open(this.host);
      this.term.unicode.activeVersion = '11';
      this.fitNow();

      this.term.attachCustomKeyEventHandler((e) => this.onKey(e));
      this.term.onData((d) => this.send(d));
      this.term.onBinary((d) => this.send(d));
      this.term.onResize(({ cols, rows }) => this.ptyId && api.pty.resize(this.ptyId, cols, rows));
      this.term.onTitleChange((title) => { this.oscTitle = title; this.tab.renderTitle(); });
      this.term.onSelectionChange(() => {
        if (settings.terminal.copyOnSelect && this.term.hasSelection()) api.clipboard.write(this.term.getSelection());
      });
      this.term.textarea.addEventListener('focus', () => this.tab.setFocused(this, true));
      this.search.onDidChangeResults((r) => updateFindCount(this, r));

      this.resizeObserver = new ResizeObserver(() => this.scheduleFit());
      this.resizeObserver.observe(this.el);

      const res = await api.pty.spawn({ cols: this.term.cols, rows: this.term.rows, cwd });
      this.ptyId = res.id;
      this.shellName = res.shell;
      this.procName = res.shell;
      panesByPty.set(res.id, this);
      const queued = earlyData.get(res.id);
      if (queued) { earlyData.delete(res.id); queued.forEach((d) => this.write(d)); }
      // In case the size changed while the shell was starting.
      api.pty.resize(res.id, this.term.cols, this.term.rows);
      this.tab.renderTitle();
    }

    send(data) {
      if (this.ptyId && !this.exited) api.pty.write(this.ptyId, data);
    }

    write(data) {
      this.term.write(data, () => api.pty.ack(this.ptyId, data.length));
    }

    onKey(e) {
      if (e.type !== 'keydown' || !isMac || !settings.terminal.naturalTextEditing) return true;
      const only = (k) => ['metaKey', 'altKey', 'ctrlKey'].every((m) => (m === k) === e[m]);
      let seq = null;
      if (only('metaKey')) {
        if (e.key === 'ArrowLeft') seq = '\x01';        // start of line
        else if (e.key === 'ArrowRight') seq = '\x05';  // end of line
        else if (e.key === 'Backspace') seq = '\x15';   // delete to start of line
      } else if (only('altKey') && !settings.terminal.macOptionIsMeta) {
        if (e.key === 'ArrowLeft') seq = '\x1bb';       // back one word
        else if (e.key === 'ArrowRight') seq = '\x1bf'; // forward one word
        else if (e.key === 'Backspace') seq = '\x17';   // delete previous word
      }
      if (seq === null) return true;
      e.preventDefault();
      this.send(seq);
      return false;
    }

    scheduleFit() {
      if (this.fitPending) return;
      this.fitPending = true;
      requestAnimationFrame(() => { this.fitPending = false; this.fitNow(); });
    }

    fitNow() {
      if (!this.el.isConnected || this.el.offsetParent === null) return;
      try { this.fit.fit(); } catch { /* not measurable yet */ }
    }

    focus() { this.term.focus(); }

    title() {
      // A running program (vim, node, ssh…) wins; at the prompt, use the
      // title the shell sets (if any) or just the shell's name.
      if (this.procName && this.procName !== this.shellName) return this.procName;
      return this.oscTitle || this.shellName || 'shell';
    }

    async refreshProcess() {
      if (!this.ptyId || this.exited) return;
      const raw = await api.pty.process(this.ptyId);
      const name = raw ? String(raw).replace(/^-/, '').split('/').pop() : '';
      if (name && name !== this.procName) {
        this.procName = name;
        this.tab.renderTitle();
      }
    }

    dispose() {
      if (this.ptyId) {
        panesByPty.delete(this.ptyId);
        if (!this.exited) api.pty.kill(this.ptyId);
      }
      this.resizeObserver?.disconnect();
      this.term.dispose();
      this.el.remove();
    }
  }

  // ======================================================================
  // Tab = a row of panes
  // ======================================================================
  let tabSeq = 0;

  class Tab {
    constructor() {
      this.id = ++tabSeq;
      this.panes = [];
      this.focused = null;

      this.view = document.createElement('div');
      this.view.className = 'tab-view';
      $('#workspace').appendChild(this.view);

      const b = document.createElement('div');
      b.className = 'tab';
      b.setAttribute('role', 'tab');
      b.draggable = true;
      b.innerHTML = '<span class="tab-dot"></span><span class="tab-title"></span><span class="tab-count"></span>' +
        '<button class="tab-close" title="Close Tab" aria-label="Close tab"><svg viewBox="0 0 16 16"><path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg></button>';
      b.addEventListener('mousedown', (e) => { if (e.button === 0) selectTab(this); });
      b.addEventListener('auxclick', (e) => { if (e.button === 1) closeTab(this); });
      b.querySelector('.tab-close').addEventListener('mousedown', (e) => e.stopPropagation());
      b.querySelector('.tab-close').addEventListener('click', (e) => { e.stopPropagation(); closeTab(this); });
      b.addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/x-prism-tab', String(this.id)); e.dataTransfer.effectAllowed = 'move'; });
      b.addEventListener('dragover', (e) => { if (e.dataTransfer.types.includes('text/x-prism-tab')) { e.preventDefault(); b.classList.add('drag-over'); } });
      b.addEventListener('dragleave', () => b.classList.remove('drag-over'));
      b.addEventListener('drop', (e) => {
        b.classList.remove('drag-over');
        const from = tabs.find((t) => String(t.id) === e.dataTransfer.getData('text/x-prism-tab'));
        if (from && from !== this) moveTab(from, tabs.indexOf(this));
      });
      this.button = b;
      $('#tabs').appendChild(b);
    }

    async addPane(cwd, after) {
      const pane = new Pane(this);
      const idx = after ? this.panes.indexOf(after) + 1 : this.panes.length;
      if (after) {
        after.weight /= 2;
        pane.weight = after.weight;
      }
      this.panes.splice(idx, 0, pane);
      this.layout();
      this.setFocused(pane);
      await pane.start(cwd);
      if (this.focused === pane && activeTab === this) pane.focus();
      return pane;
    }

    layout() {
      this.view.replaceChildren();
      this.panes.forEach((p, i) => {
        if (i > 0) this.view.appendChild(this.makeSplitter(this.panes[i - 1], p));
        p.el.style.flex = `${p.weight} 1 0px`;
        this.view.appendChild(p.el);
      });
      this.view.classList.toggle('split', this.panes.length > 1);
      this.renderTitle();
      requestAnimationFrame(() => this.fitAll());
    }

    makeSplitter(left, right) {
      const s = document.createElement('div');
      s.className = 'splitter';
      s.addEventListener('mousedown', (e) => {
        e.preventDefault();
        const lw = left.el.getBoundingClientRect().width;
        const rw = right.el.getBoundingClientRect().width;
        const total = left.weight + right.weight;
        const startX = e.clientX;
        s.classList.add('dragging');
        const move = (ev) => {
          const dx = ev.clientX - startX;
          const l = Math.max(80, Math.min(lw + rw - 80, lw + dx));
          left.weight = total * (l / (lw + rw));
          right.weight = total - left.weight;
          left.el.style.flex = `${left.weight} 1 0px`;
          right.el.style.flex = `${right.weight} 1 0px`;
        };
        const up = () => {
          s.classList.remove('dragging');
          window.removeEventListener('mousemove', move);
          window.removeEventListener('mouseup', up);
        };
        window.addEventListener('mousemove', move);
        window.addEventListener('mouseup', up);
      });
      s.addEventListener('dblclick', () => {
        this.panes.forEach((p) => { p.weight = 1; p.el.style.flex = '1 1 0px'; });
      });
      return s;
    }

    setFocused(pane, fromFocusEvent) {
      if (this.focused === pane && fromFocusEvent) return;
      this.focused = pane;
      this.panes.forEach((p) => p.el.classList.toggle('focused', p === pane));
      this.renderTitle();
      if (findOpen()) runFind(0);
    }

    removePane(pane) {
      const i = this.panes.indexOf(pane);
      if (i < 0) return;
      const neighbour = this.panes[i - 1] || this.panes[i + 1];
      if (neighbour) neighbour.weight += pane.weight;
      this.panes.splice(i, 1);
      pane.dispose();
      if (!this.panes.length) { closeTab(this); return; }
      this.layout();
      this.setFocused(neighbour);
      if (activeTab === this) neighbour.focus();
    }

    cycleFocus(dir) {
      if (this.panes.length < 2) return;
      const i = this.panes.indexOf(this.focused);
      const next = this.panes[(i + dir + this.panes.length) % this.panes.length];
      this.setFocused(next);
      next.focus();
    }

    renderTitle() {
      const p = this.focused || this.panes[0];
      const title = p ? p.title() : 'shell';
      this.button.querySelector('.tab-title').textContent = title;
      this.button.querySelector('.tab-count').textContent = this.panes.length > 1 ? String(this.panes.length) : '';
      this.button.title = title;
      if (activeTab === this) document.title = title;
    }

    fitAll() { this.panes.forEach((p) => p.fitNow()); }

    dispose() {
      this.panes.forEach((p) => p.dispose());
      this.panes = [];
      this.view.remove();
      this.button.remove();
    }
  }

  // ======================================================================
  // Tab management
  // ======================================================================
  function focusedPane() {
    return activeTab ? activeTab.focused : null;
  }

  async function currentCwd() {
    const p = focusedPane();
    if (!p || !p.ptyId) return undefined;
    try { return (await api.pty.cwd(p.ptyId)) || undefined; } catch { return undefined; }
  }

  async function newTab() {
    const cwd = await currentCwd();
    const tab = new Tab();
    tabs.push(tab);
    selectTab(tab);
    await tab.addPane(cwd);
    return tab;
  }

  async function splitPane() {
    if (!activeTab) return newTab();
    const cwd = await currentCwd();
    await activeTab.addPane(cwd, activeTab.focused);
  }

  function selectTab(tab) {
    if (!tab) return;
    activeTab = tab;
    for (const t of tabs) {
      const on = t === tab;
      t.view.classList.toggle('active', on);
      t.button.classList.toggle('active', on);
      t.button.setAttribute('aria-selected', String(on));
    }
    tab.button.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    tab.renderTitle();
    requestAnimationFrame(() => {
      tab.fitAll();
      if (!settingsOpen() && !findOpen()) tab.focused?.focus();
    });
  }

  function closeTab(tab) {
    const i = tabs.indexOf(tab);
    if (i < 0) return;
    tabs.splice(i, 1);
    tab.dispose();
    if (!tabs.length) { api.closeWindow(); return; }
    if (activeTab === tab) selectTab(tabs[Math.min(i, tabs.length - 1)]);
  }

  function moveTab(tab, toIndex) {
    const from = tabs.indexOf(tab);
    tabs.splice(from, 1);
    tabs.splice(toIndex, 0, tab);
    const bar = $('#tabs');
    tabs.forEach((t) => bar.appendChild(t.button));
  }

  function cycleTab(dir) {
    if (tabs.length < 2) return;
    const i = tabs.indexOf(activeTab);
    selectTab(tabs[(i + dir + tabs.length) % tabs.length]);
  }

  api.pty.onData((id, data) => {
    const pane = panesByPty.get(id);
    if (pane) pane.write(data);
    else {
      if (!earlyData.has(id)) earlyData.set(id, []);
      earlyData.get(id).push(data);
    }
  });

  api.pty.onExit((id) => {
    const pane = panesByPty.get(id);
    if (!pane) return;
    pane.exited = true;
    pane.tab.removePane(pane);
  });

  // Keep tab titles showing the running program (e.g. "vim", "node").
  setInterval(() => {
    for (const t of tabs) for (const p of t.panes) p.refreshProcess();
  }, 1500);

  // ======================================================================
  // Edit commands
  // ======================================================================
  function terminalHasFocus() {
    const ae = document.activeElement;
    return !!(ae && ae.classList && ae.classList.contains('xterm-helper-textarea'));
  }

  async function edit(cmd) {
    const pane = focusedPane();
    if (!terminalHasFocus() || !pane) { api.nativeEdit(cmd); return; }
    const t = pane.term;
    if (cmd === 'copy' || cmd === 'cut') {
      if (t.hasSelection()) api.clipboard.write(t.getSelection());
    } else if (cmd === 'paste') {
      const text = await api.clipboard.read();
      if (text) t.paste(text);
    } else if (cmd === 'selectAll') {
      t.selectAll();
    }
  }

  function changeFontSize(delta) {
    const t = settings.terminal;
    t.fontSize = delta === 0 ? DEFAULT_FONT_SIZE : Math.max(8, Math.min(40, t.fontSize + delta));
    applyAppearance();
    save();
    if (settingsOpen()) renderSettings();
  }

  // ======================================================================
  // Find
  // ======================================================================
  const findState = { caseSensitive: false, regex: false };

  function findOpen() { return !$('#findbar').hidden; }

  function findOptions(incremental) {
    const t = settings.theme;
    return {
      caseSensitive: findState.caseSensitive,
      regex: findState.regex,
      incremental,
      decorations: {
        matchBackground: t.accent,
        matchBorder: t.accent,
        matchOverviewRuler: t.accent,
        activeMatchBackground: t.cursor || t.accent,
        activeMatchBorder: t.foreground,
        activeMatchColorOverviewRuler: t.foreground
      }
    };
  }

  function runFind(dir) {
    const pane = focusedPane();
    if (!pane) return;
    const q = $('#find-input').value;
    if (!q) { pane.search.clearDecorations(); $('#find-count').textContent = ''; return; }
    try {
      if (dir < 0) pane.search.findPrevious(q, findOptions(false));
      else pane.search.findNext(q, findOptions(dir === 0));
    } catch {
      $('#find-count').textContent = 'Invalid';
    }
  }

  function updateFindCount(pane, r) {
    if (pane !== focusedPane()) return;
    const el = $('#find-count');
    if (!$('#find-input').value) { el.textContent = ''; return; }
    el.textContent = r.resultCount === 0 ? 'No results'
      : r.resultIndex >= 0 ? `${r.resultIndex + 1} of ${r.resultCount}` : `${r.resultCount}+`;
  }

  function openFind() {
    const bar = $('#findbar');
    bar.hidden = false;
    const pane = focusedPane();
    if (pane && pane.term.hasSelection()) $('#find-input').value = pane.term.getSelection().split('\n')[0];
    $('#find-input').select();
    $('#find-input').focus();
    runFind(0);
  }

  function closeFind() {
    $('#findbar').hidden = true;
    for (const t of tabs) for (const p of t.panes) p.search.clearDecorations();
    $('#find-count').textContent = '';
    focusedPane()?.focus();
  }

  $('#find-input').addEventListener('input', () => runFind(0));
  $('#find-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); runFind(e.shiftKey ? -1 : 1); }
    else if (e.key === 'Escape') { e.preventDefault(); closeFind(); }
  });
  $('#find-next').addEventListener('click', () => runFind(1));
  $('#find-prev').addEventListener('click', () => runFind(-1));
  $('#find-close').addEventListener('click', closeFind);
  for (const [id, key] of [['#find-case', 'caseSensitive'], ['#find-regex', 'regex']]) {
    $(id).addEventListener('click', () => {
      findState[key] = !findState[key];
      $(id).setAttribute('aria-pressed', String(findState[key]));
      runFind(0);
    });
  }

  // ======================================================================
  // Settings drawer
  // ======================================================================
  function settingsOpen() { return !$('#settings').hidden; }

  function toggleSettings(force) {
    const open = force ?? !settingsOpen();
    $('#settings').hidden = !open;
    $('#btn-settings').classList.toggle('on', open);
    if (open) renderSettings();
    else focusedPane()?.focus();
  }

  // --- tiny DOM builders --------------------------------------------------
  function h(tag, props = {}, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k === 'class') el.className = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'text') el.textContent = v;
      else if (v !== undefined && v !== null && v !== false) el.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat()) if (kid) el.append(kid);
    return el;
  }

  function section(title, ...kids) {
    return h('section', { class: 's-section' }, h('h3', { text: title }), ...kids);
  }

  function row(label, control, hint) {
    return h('div', { class: 's-row' },
      h('label', {}, label, hint ? h('span', { class: 'hint', text: hint }) : null),
      h('div', { class: 's-ctrl' }, control));
  }

  /** A colour picker + hex field. `allowEmpty` lets the user clear it to "auto". */
  function colorInput(get, set, { allowEmpty = false, fallback } = {}) {
    const value = () => get() || (fallback ? fallback() : '#000000');
    const picker = h('input', { type: 'color', value: value(), 'aria-label': 'Pick colour' });
    const hex = h('input', { class: 's-input hex', type: 'text', value: get() || '', placeholder: allowEmpty ? 'auto' : '', spellcheck: 'false', maxlength: 7 });
    picker.addEventListener('input', () => { set(picker.value); hex.value = picker.value; hex.classList.remove('invalid'); });
    hex.addEventListener('input', () => {
      let v = hex.value.trim();
      if (v && !v.startsWith('#')) v = '#' + v;
      if (allowEmpty && v === '') { set(''); picker.value = value(); hex.classList.remove('invalid'); return; }
      if (/^#[0-9a-fA-F]{6}$/.test(v)) { set(v.toLowerCase()); picker.value = v; hex.classList.remove('invalid'); }
      else hex.classList.add('invalid');
    });
    return [h('div', { class: 'swatch' }, picker), hex];
  }

  function slider(get, set, { min, max, step, fmt = (v) => v }) {
    const input = h('input', { type: 'range', min, max, step, value: get() });
    const out = h('output', { text: fmt(get()) });
    const paint = () => input.style.setProperty('--fill', ((input.value - min) / (max - min)) * 100 + '%');
    paint();
    input.addEventListener('input', () => { set(Number(input.value)); out.textContent = fmt(Number(input.value)); paint(); });
    return h('div', { class: 's-range' }, input, out);
  }

  function toggle(get, set) {
    const input = h('input', { type: 'checkbox', role: 'switch' });
    input.checked = !!get();
    input.addEventListener('change', () => set(input.checked));
    return h('label', { class: 'switch' }, input, h('span'));
  }

  function select(options, get, set) {
    const el = h('select', { class: 's-select' }, options.map(([v, l]) => h('option', { value: v, text: l })));
    el.value = String(get());
    el.addEventListener('change', () => set(el.value));
    return el;
  }

  function textInput(get, set, { placeholder = '', cls = 's-input wide', list } = {}) {
    const el = h('input', { class: cls, type: 'text', value: get(), placeholder, spellcheck: 'false', list });
    el.addEventListener('input', () => set(el.value));
    return el;
  }

  function numberInput(get, set, { min, max, step = 1 }) {
    const el = h('input', { class: 's-input num', type: 'number', value: get(), min, max, step });
    el.addEventListener('change', () => {
      const v = Math.max(min, Math.min(max, Number(el.value)));
      if (Number.isFinite(v)) { el.value = v; set(v); }
    });
    return el;
  }

  // --- setters --------------------------------------------------------------
  function setTheme(key, value, { keepName = false } = {}) {
    settings.theme[key] = value;
    if (!keepName && THEMES.some((p) => p.name === settings.theme.name)) {
      settings.theme.name = 'Custom';
      const nameInput = $('#theme-name');
      if (nameInput) nameInput.value = 'Custom';
      document.querySelectorAll('.preset.selected').forEach((el) => el.classList.remove('selected'));
    }
    applyAppearance();
    save();
  }
  function setTerm(key, value) { settings.terminal[key] = value; applyAppearance(); save(); }
  function setShell(key, value) { settings.shell[key] = value; save(); }

  function presetCard(p) {
    const art = h('div', { class: 'preset-art', style: `background:${p.primary}` },
      h('div', { class: 'bar', style: `background:${p.secondary}` },
        h('i', { style: `background:${p.accent}` }), h('i', { style: `background:${withAlpha(p.foreground, 0.3)}` })),
      h('div', { class: 'body' },
        h('div', { class: 'line', style: `width:70%;background:${p.foreground}` }),
        h('div', { class: 'line', style: `width:45%;background:${p.ansi[2]}` }),
        h('div', { class: 'dots' }, [1, 2, 3, 4, 5, 6].map((i) => h('b', { style: `background:${p.ansi[i]}` })))));
    return h('button', {
      class: 'preset' + (settings.theme.name === p.name ? ' selected' : ''),
      title: `Apply ${p.name}`,
      onclick: () => {
        settings.theme = JSON.parse(JSON.stringify(p));
        applyAppearance();
        api.settings.update({ theme: settings.theme }); // window blur/opacity change in main
        renderSettings();
      }
    }, art, h('div', { class: 'preset-name', text: p.name }));
  }

  function renderSettings() {
    const body = $('#settings-body');
    const scroll = body.scrollTop;
    const t = settings.theme;
    const term = settings.terminal;
    const pct = (v) => Math.round(v * 100) + '%';
    const accentDefault = () => settings.theme.accent;

    const ansiGrid = h('div', { class: 'ansi-grid' }, t.ansi.map((c, i) => {
      const picker = h('input', { type: 'color', value: c, title: ANSI_NAMES[i], 'aria-label': ANSI_NAMES[i] });
      picker.addEventListener('input', () => {
        const ansi = settings.theme.ansi.slice();
        ansi[i] = picker.value;
        setTheme('ansi', ansi);
      });
      return h('div', { class: 'swatch', title: ANSI_NAMES[i] }, picker);
    }));

    const fonts = h('datalist', { id: 'font-list' },
      ['Menlo, monospace', '"SF Mono", Menlo, monospace', 'Monaco, monospace', '"JetBrains Mono", Menlo, monospace',
        '"Fira Code", Menlo, monospace', '"Cascadia Code", Menlo, monospace', '"Source Code Pro", Menlo, monospace',
        '"IBM Plex Mono", Menlo, monospace', '"Hack", Menlo, monospace', '"Courier New", monospace']
        .map((f) => h('option', { value: f })));

    body.replaceChildren(
      section('Presets', h('div', { class: 'presets' }, THEMES.map(presetCard))),

      section('Colours',
        row('Primary', colorInput(() => settings.theme.primary, (v) => setTheme('primary', v)), 'Terminal background'),
        row('Secondary', colorInput(() => settings.theme.secondary, (v) => setTheme('secondary', v)), 'Tab bar and panels'),
        row('Accent', colorInput(() => settings.theme.accent, (v) => setTheme('accent', v)), 'Highlights, cursor, selection'),
        row('Text', colorInput(() => settings.theme.foreground, (v) => setTheme('foreground', v))),
        row('Cursor', colorInput(() => settings.theme.cursor, (v) => setTheme('cursor', v), { allowEmpty: true, fallback: accentDefault }), 'Empty = accent'),
        row('Selection', colorInput(() => settings.theme.selection, (v) => setTheme('selection', v), { allowEmpty: true, fallback: accentDefault }), 'Empty = accent')
      ),

      section('Transparency',
        row('Background', slider(() => t.backgroundOpacity, (v) => setTheme('backgroundOpacity', v, { keepName: true }), { min: 0.1, max: 1, step: 0.01, fmt: pct }), 'Text stays fully opaque'),
        row('Tab bar & panels', slider(() => t.chromeOpacity, (v) => setTheme('chromeOpacity', v, { keepName: true }), { min: 0.1, max: 1, step: 0.01, fmt: pct })),
        row('Whole window', slider(() => t.windowOpacity, (v) => setTheme('windowOpacity', v, { keepName: true }), { min: 0.3, max: 1, step: 0.01, fmt: pct }), 'Fades text too'),
        isMac ? row('Blur behind window', toggle(() => t.blur, (v) => setTheme('blur', v, { keepName: true })), 'Frosted glass effect') : null
      ),

      section('Terminal colours',
        h('details', { class: 's-details' }, h('summary', { text: 'ANSI palette (16 colours)' }), ansiGrid)),

      section('Text',
        fonts,
        h('div', { class: 's-stack' },
          h('label', { text: 'Font family' }),
          textInput(() => term.fontFamily, (v) => { if (v.trim()) setTerm('fontFamily', v); }, { list: 'font-list', placeholder: 'Menlo, monospace' })),
        row('Size', slider(() => term.fontSize, (v) => setTerm('fontSize', v), { min: 8, max: 32, step: 1, fmt: (v) => v + 'px' })),
        row('Line height', slider(() => term.lineHeight, (v) => setTerm('lineHeight', v), { min: 1, max: 2, step: 0.05, fmt: (v) => v.toFixed(2) })),
        row('Letter spacing', slider(() => term.letterSpacing, (v) => setTerm('letterSpacing', v), { min: -1, max: 4, step: 0.5, fmt: (v) => v + 'px' })),
        row('Weight', select([['normal', 'Regular'], ['300', 'Light'], ['500', 'Medium'], ['600', 'Semibold'], ['bold', 'Bold']], () => term.fontWeight, (v) => setTerm('fontWeight', v))),
        row('Padding', slider(() => term.padding, (v) => setTerm('padding', v), { min: 0, max: 32, step: 1, fmt: (v) => v + 'px' })),
        row('Minimum contrast', slider(() => term.minimumContrastRatio, (v) => setTerm('minimumContrastRatio', v), { min: 1, max: 7, step: 0.5, fmt: (v) => v === 1 ? 'Off' : v + ':1' }))
      ),

      section('Cursor',
        row('Style', select([['bar', 'Bar'], ['block', 'Block'], ['underline', 'Underline']], () => term.cursorStyle, (v) => setTerm('cursorStyle', v))),
        row('Blink', toggle(() => term.cursorBlink, (v) => setTerm('cursorBlink', v)))
      ),

      section('Shell',
        h('div', { class: 's-stack' },
          h('label', {}, 'Shell program', h('span', { class: 'hint', text: `Empty = your login shell (${info.shell || '/bin/zsh'}). Applies to new tabs.` })),
          textInput(() => settings.shell.path, (v) => setShell('path', v), { placeholder: info.shell || '/bin/zsh' })),
        h('div', { class: 's-stack' },
          h('label', {}, 'Arguments', h('span', { class: 'hint', text: '-l starts a login shell so your profile is loaded.' })),
          textInput(() => settings.shell.args, (v) => setShell('args', v), { placeholder: '-l' })),
        h('div', { class: 's-stack' },
          h('label', {}, 'Start folder', h('span', { class: 'hint', text: 'Empty = home folder. Splits and new tabs open where you are.' })),
          textInput(() => settings.shell.cwd, (v) => setShell('cwd', v), { placeholder: '~' }))
      ),

      section('Behaviour',
        row('Copy on select', toggle(() => term.copyOnSelect, (v) => setTerm('copyOnSelect', v))),
        isMac ? row('Option key as Meta', toggle(() => term.macOptionIsMeta, (v) => setTerm('macOptionIsMeta', v)), 'For Emacs-style shortcuts') : null,
        isMac ? row('Mac text editing keys', toggle(() => term.naturalTextEditing, (v) => setTerm('naturalTextEditing', v)), '⌥←/→ jump words, ⌘←/→ line ends') : null,
        row('Scrollback lines', numberInput(() => term.scrollback, (v) => setTerm('scrollback', v), { min: 100, max: 200000, step: 100 }))
      ),

      section('Theme file',
        h('div', { class: 's-stack' },
          h('label', { text: 'Theme name' }),
          textInput(() => settings.theme.name, (v) => setTheme('name', v || 'Custom', { keepName: true }), { placeholder: 'My theme' })),
        h('div', { class: 's-buttons' },
          h('button', { class: 's-btn primary', text: 'Export…', onclick: async () => { if (await api.theme.export(settings.theme)) toast('Theme exported'); } }),
          h('button', {
            class: 's-btn', text: 'Import…', onclick: async () => {
              const theme = await api.theme.import();
              if (!theme) return;
              settings.theme = theme;
              applyAppearance();
              await api.settings.update({ theme });
              renderSettings();
              toast(`Imported “${theme.name}”`);
            }
          }),
          h('button', {
            class: 's-btn danger', text: 'Reset all', onclick: async () => {
              settings = await api.settings.reset();
              applyAppearance();
              renderSettings();
              toast('Settings reset');
            }
          }))
      )
    );
    const nameInputs = body.querySelectorAll('.s-section:last-child input[type="text"]');
    if (nameInputs[0]) nameInputs[0].id = 'theme-name';
    body.scrollTop = scroll;
  }

  $('#settings-close').addEventListener('click', () => toggleSettings(false));
  $('#settings').addEventListener('keydown', (e) => { if (e.key === 'Escape') toggleSettings(false); });

  // ======================================================================
  // Wiring
  // ======================================================================
  $('#btn-new-tab').addEventListener('click', () => newTab());
  $('#btn-split').addEventListener('click', () => splitPane());
  $('#btn-settings').addEventListener('click', () => toggleSettings());
  $('#tabbar').addEventListener('dblclick', (e) => {
    if (e.target.id === 'tabs') newTab();
  });

  $('#workspace').addEventListener('contextmenu', (e) => {
    e.preventDefault();
    api.contextMenu({ hasSelection: !!focusedPane()?.term.hasSelection() });
  });

  api.onMenu((action, arg) => {
    switch (action) {
      case 'new-tab': newTab(); break;
      case 'split': splitPane(); break;
      case 'close-pane': {
        if (settingsOpen()) { toggleSettings(false); break; }
        const p = focusedPane();
        if (p) p.tab.removePane(p);
        else api.closeWindow();
        break;
      }
      case 'close-tab': if (activeTab) closeTab(activeTab); break;
      case 'next-tab': cycleTab(1); break;
      case 'prev-tab': cycleTab(-1); break;
      case 'next-pane': activeTab?.cycleFocus(1); break;
      case 'prev-pane': activeTab?.cycleFocus(-1); break;
      case 'select-tab': selectTab(arg === 8 ? tabs[tabs.length - 1] : tabs[arg]); break;
      case 'edit': edit(arg); break;
      case 'find': openFind(); break;
      case 'clear': focusedPane()?.term.clear(); break;
      case 'font-size': changeFontSize(arg); break;
      case 'toggle-settings': toggleSettings(); break;
      case 'fullscreen': document.body.classList.toggle('fullscreen', !!arg); break;
    }
  });

  api.settings.onChanged((next) => {
    settings = next;
    applyAppearance();
    if (settingsOpen()) renderSettings();
  });

  window.addEventListener('focus', () => {
    if (!settingsOpen() && !findOpen()) focusedPane()?.focus();
  });

  // ======================================================================
  // Boot
  // ======================================================================
  (async function boot() {
    [info, settings] = await Promise.all([api.info(), api.settings.get()]);
    isMac = info.platform === 'darwin';
    document.body.classList.add('platform-' + info.platform);
    applyAppearance();
    await newTab();
  })();
})();
