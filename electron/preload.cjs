const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('chatDesktop', {
  getAppInfo: () => ipcRenderer.invoke('desktop:get-app-info'),
  chooseDataDirectory: () => ipcRenderer.invoke('desktop:choose-data-directory'),
  applyDataDirectory: (directory) =>
    ipcRenderer.invoke('desktop:apply-data-directory', directory),
  restartApplication: () => ipcRenderer.invoke('desktop:restart-app'),
})
