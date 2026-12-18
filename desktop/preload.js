const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('quizzyNative', {
  pickFolder: () => ipcRenderer.invoke('pick-folder'),
  readJsonDir: dir => ipcRenderer.invoke('read-json-dir', dir),
});
