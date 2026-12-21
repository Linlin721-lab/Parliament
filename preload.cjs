const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("desk", {
  call: (action, p) => ipcRenderer.invoke("call", action, p),
  onRoom: (cb) => ipcRenderer.on("open-room", (_, id) => cb(id)),
  changed: (cb) => ipcRenderer.on("changed", (_, kind) => cb(kind)),
});

ipcRenderer.on("chime", (_, kind) => {
  if (!["message", "complete"].includes(kind)) return;
  const audio = document.getElementById(kind);
  if (!audio) return;
  if (kind === "complete") document.getElementById("message").pause();
  audio.currentTime = 0;
  audio.play().catch(() => {});
});
