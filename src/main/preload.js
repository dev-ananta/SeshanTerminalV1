'use strict';

// The only bridge between the page and the system. The page never gets Node.
const { contextBridge, ipcRenderer } = require('electron');

function listen(channel, cb) {
  const handler = (_e, ...args) => cb(...args);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
}

contextBridge.exposeInMainWorld('prism', {
  info: () => ipcRenderer.invoke('app:info'),

  settings: {
    get: () => ipcRenderer.invoke('settings:get'),
    update: (patch) => ipcRenderer.invoke('settings:update', patch),
    reset: () => ipcRenderer.invoke('settings:reset'),
    onChanged: (cb) => listen('settings:changed', cb)
  },

  theme: {
    export: (theme) => ipcRenderer.invoke('theme:export', theme),
    import: () => ipcRenderer.invoke('theme:import')
  },

  pty: {
    spawn: (opts) => ipcRenderer.invoke('pty:spawn', opts),
    write: (id, data) => ipcRenderer.send('pty:write', id, data),
    ack: (id, n) => ipcRenderer.send('pty:ack', id, n),
    resize: (id, cols, rows) => ipcRenderer.send('pty:resize', id, cols, rows),
    kill: (id) => ipcRenderer.send('pty:kill', id),
    process: (id) => ipcRenderer.invoke('pty:process', id),
    cwd: (id) => ipcRenderer.invoke('pty:cwd', id),
    onData: (cb) => listen('pty:data', cb),
    onExit: (cb) => listen('pty:exit', cb)
  },

  clipboard: {
    read: () => ipcRenderer.invoke('clipboard:read'),
    write: (text) => ipcRenderer.send('clipboard:write', text)
  },

  openExternal: (url) => ipcRenderer.send('open-external', url),
  contextMenu: (state) => ipcRenderer.send('context-menu', state),
  nativeEdit: (cmd) => ipcRenderer.send('edit:native', cmd),
  newWindow: () => ipcRenderer.send('window:new'),
  closeWindow: () => ipcRenderer.send('window:close'),
  onMenu: (cb) => listen('menu', cb)
});
