const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('overlay', {
  onState: (fn) => ipcRenderer.on('state', (_e, state) => fn(state)),
  onConfig: (fn) => ipcRenderer.on('config', (_e, config) => fn(config)),
  setHeight: (h) => ipcRenderer.send('overlay-height', h),
  ready: () => ipcRenderer.send('overlay-ready'),
});
