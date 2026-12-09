const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("namelessDesktop", Object.freeze({
  platform: process.platform,
  version: "5.3.0",
  openApprovedApp: (appId) => ipcRenderer.invoke("desktop:open-app", appId),
  chooseFiles: () => ipcRenderer.invoke("desktop:choose-file"),
  readSelectedFile: (filePath) => ipcRenderer.invoke("desktop:read-selected-file", filePath),
  saveTextFile: (payload) => ipcRenderer.invoke("desktop:save-text-file", payload),
  minimize: () => ipcRenderer.invoke("desktop:minimize"),
  toggleMaximize: () => ipcRenderer.invoke("desktop:toggle-maximize"),
  close: () => ipcRenderer.invoke("desktop:close")
}));
