const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('settings', {
  get: () => ipcRenderer.invoke('settings-get'),
  set: (patch) => ipcRenderer.send('settings-set', patch),
  reset: () => ipcRenderer.send('settings-reset'),
  resetPosition: () => ipcRenderer.send('settings-reset-position'),
  onChange: (fn) => ipcRenderer.on('config', (_e, config) => fn(config)),
});
