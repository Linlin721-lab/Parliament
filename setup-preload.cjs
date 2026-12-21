const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("setupDesk", {
  info: () => ipcRenderer.invoke("setup:info"),
  browse: (current) => ipcRenderer.invoke("setup:browse", current),
  preview: (parent) => ipcRenderer.invoke("setup:preview", parent),
  confirm: (parent) => ipcRenderer.invoke("setup:confirm", parent),
  cancel: () => ipcRenderer.invoke("setup:cancel"),
});
