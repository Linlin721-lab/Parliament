import { createAlerts } from "./alerts.mjs";
import {
  app,
  BrowserWindow,
  Menu,
  Tray,
  ipcMain,
  dialog,
  Notification,
  nativeImage,
  safeStorage,
  clipboard,
} from "electron";
import path from "node:path";
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { DatabaseSync } from "node:sqlite";
import * as provider from "./providers.mjs";
import { createCore } from "./core.mjs";
import {
  resolveStorage,
  savedParent,
  remember,
  pickParent,
} from "./storage.mjs";
const base = import.meta.dirname;
const test = process.argv.includes("--parliament-test");
function setupStorage() {
  const override = process.env.PARLIAMENT_STORAGE_ROOT;
  const choice = resolveStorage({
    override,
    saved: override ? "" : savedParent(),
    pick: pickParent,
    legacy: ["D:\\", path.dirname(process.execPath)],
  });
  if (!choice) process.exit(0);
  const { dir, parent, persist } = choice;
  if (
    app.isPackaged &&
    (dir.toLowerCase() + "\\").startsWith(
      path.dirname(process.execPath).toLowerCase() + "\\",
    )
  )
    throw Error("请在程序安装目录外选择数据位置，以便升级时保留数据。");
  fs.mkdirSync(dir, { recursive: true });
  if (fs.realpathSync.native(dir).toLowerCase() !== dir.toLowerCase())
    throw Error("数据目录不可为链接");
  const sid = execFileSync(
    path.join(process.env.SystemRoot, "System32", "whoami.exe"),
    ["/user", "/fo", "csv", "/nh"],
    { encoding: "utf8", windowsHide: true },
  ).match(/S-1-[\d-]+/)[0];
  execFileSync(
    path.join(process.env.SystemRoot, "System32", "icacls.exe"),
    [
      dir,
      "/inheritance:r",
      "/grant:r",
      "*" + sid + ":(OI)(CI)F",
      "*S-1-5-18:(OI)(CI)F",
    ],
    { windowsHide: true },
  );
  if (persist) remember(parent);
  return dir;
}
function storagePath() {
  if (test)
    return path.resolve(
      ".cache",
      "desktop-test",
      String(
        Number(
          process.argv.find((s) => s.startsWith("--test-id="))?.split("=")[1],
        ),
      ),
    );
  try {
    return setupStorage();
  } catch (error) {
    dialog.showErrorBox(
      "议会 · 数据目录不可用",
      error.code || error.status
        ? "无法访问数据目录或保存设置，请检查目录权限和磁盘连接。"
        : error.message,
    );
    process.exit(1);
  }
}
const dir = storagePath();
const defaultFolder = path.dirname(dir);
for (const k of ["userData", "sessionData", "temp", "crashDumps", "logs"]) {
  const folder = path.join(dir, k);
  fs.mkdirSync(folder, { recursive: true });
  app.setPath(k, folder);
}
process.env.TEMP = process.env.TMP = app.getPath("temp");
app.setAppUserModelId("local.parliament.preview");
let win,
  core,
  tray,
  alerts,
  quitting = false,
  timer,
  remote,
  generation = 0;
const home = path.join(base, "web", "index.html"),
  icon = path.join(base, "icon.png");
let fullRefresh = false;
const emit = (kind) => {
  if (kind !== "stream") fullRefresh = true;
  if (!timer)
    timer = setTimeout(() => {
      timer = null;
      if (win && !win.isDestroyed())
        win.webContents.send("changed", fullRefresh ? "state" : "active");
      fullRefresh = false;
    }, 70);
};
function show() {
  if (!test && !win.isVisible()) void core.refreshModels();
  win.show();
  win.focus();
}
async function handle(e, action, p = {}) {
  if (e.senderFrame.url !== pathToFileURL(home).href) throw Error("来源无效");
  if (action === "dataPath") return dir;
  if (action === "export") {
    const file = (
      await dialog.showSaveDialog(win, {
        defaultPath: path.join(
          defaultFolder,
          path.basename(p.name).replace(/[<>:"|?*]/g, "_"),
        ),
      })
    ).filePath;
    if (!file) return;
    if (!/^[A-Z]:\\/i.test(file)) throw Error("请选择本地路径");
    fs.writeFileSync(file, Buffer.from(p.body, "base64"));
    return;
  }
  if (action === "describePath") {
    const { describe } = await import("./project-read.mjs");
    try {
      return describe(p.path, dir);
    } catch (e) {
      return { error: e.message };
    }
  }
  if (action === "readSelected") {
    const { filePaths } = await dialog.showOpenDialog(win, {
      title: "选择文件提取正文 · 发送后本轮 AI 可读",
      properties: ["openFile"],
      defaultPath: defaultFolder,
    });
    if (!filePaths.length) return null;
    const { readSelected } = await import("./reader.mjs");
    return readSelected(filePaths[0], dir);
  }
  if (action === "folder")
    return (
      await dialog.showOpenDialog(win, {
        properties: ["openDirectory"],
        defaultPath: defaultFolder,
      })
    ).filePaths[0];
  if (action === "copy") {
    clipboard.writeText(p.text);
    return;
  }
  if (action === "auto") {
    if (p.value !== undefined)
      app.setLoginItemSettings({ openAtLogin: p.value });
    return app.getLoginItemSettings().openAtLogin;
  }
  if (action === "remote") {
    if (remote && remote.expires < Date.now()) {
      remote.close();
      remote = null;
    }
    if (p.enable === false) {
      generation++;
      remote?.close();
      remote = null;
    }
    if (p.enable === true) {
      const id = ++generation;
      remote?.close();
      remote = null;
      const service = await (
        await import("./remote.mjs")
      ).startRemote(core, p.roomId);
      if (id !== generation) {
        service.close();
        return null;
      }
      remote = { ...service, room: p.roomId, expires: Date.now() + 1800000 };
    }
    if (remote) {
      const { url, code, fingerprint, room } = remote;
      return { url, code, fingerprint, room };
    }
    return null;
  }
  if (action === "backup") {
    const file = path.join(dir, "backups", Date.now() + ".db");
    fs.mkdirSync(path.dirname(file), { recursive: true });
    core.db.prepare("VACUUM INTO ?").run(file);
    return file;
  }
  if (action === "restore") {
    const root = path.join(dir, "backups");
    const file = (
      await dialog.showOpenDialog(win, {
        defaultPath: root,
        filters: [{ name: "议会快照", extensions: ["db"] }],
      })
    ).filePaths[0];
    if (!file) return;
    if (path.dirname(file) !== root || !/^\d+\.db$/.test(path.basename(file)))
      throw Error("请选择本机议会快照");
    const check = new DatabaseSync(file, { readOnly: true });
    try {
      check.prepare("SELECT id FROM records").get();
      if (
        check.prepare("PRAGMA integrity_check").get().integrity_check !== "ok"
      )
        throw Error("快照损坏");
    } finally {
      check.close();
    }
    if (
      (
        await dialog.showMessageBox(win, {
          message: "将先备份当前数据库，再恢复快照并重启。",
          buttons: ["取消", "恢复"],
        })
      ).response !== 1
    )
      return;
    await handle(e, "backup");
    fs.copyFileSync(file, path.join(dir, "restore.db"));
    app.relaunch();
    app.quit();
    return;
  }
  const result = await core.call(action, p);
  if (action === "state" && !quitting) alerts?.sync(result.rooms);
  return result;
}
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", () => win && show());
  app.on("before-quit", () => {
    quitting = true;
    alerts?.stop();
    generation++;
    remote?.close();
    core?.shutdown();
  });
  app.on("will-quit", () => core?.db.close());
  app.whenReady().then(async () => {
    const restore = path.join(dir, "restore.db");
    if (fs.existsSync(restore)) {
      const db = path.join(dir, "parliament.db");
      const old = new DatabaseSync(db);
      old.exec("PRAGMA wal_checkpoint(TRUNCATE)");
      old.close();
      fs.renameSync(restore, db);
    }
    core = createCore({
      dir,
      provider: test ? { ...provider, listModels: undefined } : provider,
      emit,
      seal: (key) => safeStorage.encryptString(key).toString("base64"),
      unseal: (v) => safeStorage.decryptString(Buffer.from(v, "base64")),
      notify: (title, body, roomId, report) => {
        if (test || quitting) return;
        alerts?.incoming(report);
        if (!Notification.isSupported()) return;
        if (!win?.isFocused() || body.includes("提到") || report) {
          const n = new Notification({ title, body, icon, silent: true });
          n.on("click", () => {
            if (win && !win.isDestroyed()) {
              show();
              win.webContents.send("open-room", roomId);
            }
          });
          n.show();
        }
      },
    });
    const accountsDir = path.join(dir, "accounts");
    if (!test && fs.existsSync(accountsDir))
      for (const id of fs.readdirSync(accountsDir))
        provider.cleanCamTemp(path.join(accountsDir, id), 0).catch(() => {});
    Menu.setApplicationMenu(null);
    win = new BrowserWindow({
      width: 1390,
      height: 890,
      minWidth: 880,
      minHeight: 600,
      icon,
      show: !test,
      backgroundColor: "#f2f5fa",
      webPreferences: {
        autoplayPolicy: "no-user-gesture-required",
        backgroundThrottling: !test,
        preload: path.join(base, "preload.cjs"),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    win.webContents.on("will-navigate", (e) => e.preventDefault());
    win.webContents.session.setPermissionRequestHandler((_, __, cb) =>
      cb(false),
    );
    win.on("close", (e) => {
      if (!quitting) {
        e.preventDefault();
        win.hide();
      }
    });
    win.on("minimize", () => win.hide());
    win.webContents.on("render-process-gone", () => {
      if (!quitting) win.reload();
    });
    const normal = nativeImage.createFromPath(icon),
      highlight = nativeImage.createFromPath(
        path.join(base, "web", "unread.png"),
      );
    const muted = path.join(dir, "mute-message-sound");
    let sound = !fs.existsSync(muted);
    tray = new Tray(normal);
    alerts = createAlerts({
      tray,
      win,
      normal,
      highlight,
      play: (kind) => {
        if (sound && !test) win.webContents.send("chime", kind);
      },
    });
    tray.setToolTip("议会 · Parliament Preview");
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: "打开议会", click: show },
        {
          label: "消息提示音",
          type: "checkbox",
          checked: sound,
          click: (item) => {
            sound = item.checked;
            if (sound) fs.rmSync(muted, { force: true });
            else fs.writeFileSync(muted, "");
          },
        },
        { label: "停止全部", click: () => core.call("stop") },
        { label: "退出", click: () => app.quit() },
      ]),
    );
    tray.on("click", show);
    ipcMain.handle("call", handle);
    await win.loadFile(home);
    if (!test) void core.refreshModels();
  });
}
