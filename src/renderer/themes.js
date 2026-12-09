/*
 * Built-in theme presets.
 * Loaded by the renderer as a plain <script> (exposes window.PRISM_THEMES)
 * and by the main process via require() (module.exports).
 *
 * A theme is made of:
 *   primary    – terminal background colour
 *   secondary  – tab bar, panels and other chrome
 *   accent     – highlights: active tab, cursor, selection, focus rings
 *   foreground – default text colour
 *   cursor / selection – optional overrides ('' = derive from accent)
 *   backgroundOpacity – opacity of the terminal background (0.1 – 1)
 *   chromeOpacity     – opacity of the tab bar and panels (0.1 – 1)
 *   windowOpacity     – opacity of the whole window, text included (0.3 – 1)
 *   blur       – macOS frosted-glass blur behind transparent areas
 *   ansi       – the 16 terminal colours, in standard order
 */
(function (root) {
  'use strict';

  const ANSI_NAMES = [
    'Black', 'Red', 'Green', 'Yellow', 'Blue', 'Magenta', 'Cyan', 'White',
    'Bright Black', 'Bright Red', 'Bright Green', 'Bright Yellow',
    'Bright Blue', 'Bright Magenta', 'Bright Cyan', 'Bright White'
  ];

  const darkAnsi = [
    '#1e2130', '#f07178', '#a6da95', '#eed49f', '#8aadf4', '#c6a0f6', '#8bd5ca', '#cad3f5',
    '#5b6078', '#ff8a94', '#b8e8a5', '#f5dfb0', '#a3bff8', '#d5b6fa', '#a2e3da', '#ffffff'
  ];

  const THEMES = [
    {
      name: 'Prism Night',
      primary: '#12141c', secondary: '#1a1d29', accent: '#8b9cff', foreground: '#d6dbef',
      cursor: '', selection: '',
      backgroundOpacity: 0.9, chromeOpacity: 0.96, windowOpacity: 1, blur: true,
      ansi: darkAnsi
    },
    {
      name: 'Glass',
      primary: '#0b0d12', secondary: '#11141b', accent: '#5eead4', foreground: '#e6edf3',
      cursor: '', selection: '',
      backgroundOpacity: 0.6, chromeOpacity: 0.7, windowOpacity: 1, blur: true,
      ansi: [
        '#20242d', '#ff7b8a', '#7ee2a8', '#f8d679', '#7cb7ff', '#d0a7ff', '#5eead4', '#dbe3ec',
        '#5c6573', '#ff9aa6', '#9cf0c0', '#ffe49b', '#a0ccff', '#e0c3ff', '#8df3e2', '#ffffff'
      ]
    },
    {
      name: 'Ember',
      primary: '#1a1311', secondary: '#241a17', accent: '#ff8a4c', foreground: '#f1e3d6',
      cursor: '', selection: '',
      backgroundOpacity: 0.94, chromeOpacity: 0.97, windowOpacity: 1, blur: true,
      ansi: [
        '#2a201c', '#ef6b5b', '#b5cc74', '#f2b45d', '#7fa6d6', '#d38fb8', '#7fc4b4', '#e8d9cb',
        '#6a5a52', '#ff8c7c', '#cbe08d', '#ffcb7a', '#9fc0ea', '#e8a9cf', '#9adbcb', '#fff6ee'
      ]
    },
    {
      name: 'Forest',
      primary: '#0f1712', secondary: '#16211a', accent: '#7bd88f', foreground: '#d9e8dc',
      cursor: '', selection: '',
      backgroundOpacity: 0.92, chromeOpacity: 0.96, windowOpacity: 1, blur: true,
      ansi: [
        '#1b2620', '#e67e80', '#7bd88f', '#dbbc7f', '#7fbbb3', '#d699b6', '#83c092', '#d3c6aa',
        '#4f5b55', '#f29a9c', '#9be5aa', '#e9cf99', '#9ccfc8', '#e5b3ca', '#a1d4ad', '#f2efdf'
      ]
    },
    {
      name: 'Ocean',
      primary: '#0a1622', secondary: '#0f2030', accent: '#4fc3f7', foreground: '#d4e6f5',
      cursor: '', selection: '',
      backgroundOpacity: 0.9, chromeOpacity: 0.95, windowOpacity: 1, blur: true,
      ansi: [
        '#132636', '#f2777a', '#8fd18e', '#f6c177', '#4fc3f7', '#b99cf2', '#5fdbd0', '#c9dcec',
        '#4a6378', '#ff9497', '#a9e3a8', '#ffd59a', '#81d4fa', '#cdb5f7', '#84ebe2', '#f4faff'
      ]
    },
    {
      name: 'Rose',
      primary: '#1b1218', secondary: '#261923', accent: '#f472b6', foreground: '#f3dcea',
      cursor: '', selection: '',
      backgroundOpacity: 0.92, chromeOpacity: 0.96, windowOpacity: 1, blur: true,
      ansi: [
        '#2b1f28', '#f7768e', '#9ece6a', '#e0af68', '#7aa2f7', '#f472b6', '#7dcfff', '#e9d6e2',
        '#665463', '#ff94a8', '#b5df86', '#f0c78c', '#9ab8fa', '#f9a1cf', '#a3dcff', '#fff4fa'
      ]
    },
    {
      name: 'Paper',
      primary: '#f7f6f2', secondary: '#ebe8e1', accent: '#3b6cf6', foreground: '#2b2d33',
      cursor: '', selection: '',
      backgroundOpacity: 0.97, chromeOpacity: 0.98, windowOpacity: 1, blur: true,
      ansi: [
        '#2b2d33', '#c8323a', '#2f8a3e', '#a86b00', '#2f5fd6', '#9b3fb5', '#1a8a8f', '#c9c6be',
        '#6d6f77', '#e04b52', '#3da650', '#c78400', '#4a78ee', '#b65bd1', '#26a5ab', '#ffffff'
      ]
    },
    {
      name: 'Mono',
      primary: '#050505', secondary: '#111111', accent: '#f5f5f5', foreground: '#e2e2e2',
      cursor: '', selection: '',
      backgroundOpacity: 0.95, chromeOpacity: 0.98, windowOpacity: 1, blur: false,
      ansi: [
        '#1a1a1a', '#d2d2d2', '#bdbdbd', '#e8e8e8', '#9e9e9e', '#c4c4c4', '#b0b0b0', '#dadada',
        '#555555', '#e6e6e6', '#d0d0d0', '#f5f5f5', '#bbbbbb', '#dddddd', '#cccccc', '#ffffff'
      ]
    }
  ];

  const api = { THEMES, ANSI_NAMES };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.PRISM_THEMES = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
