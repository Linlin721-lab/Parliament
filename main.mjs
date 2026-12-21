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
  shell,
  powerSaveBlocker,
} from "electron";
import path from "node:path";
import fs from "node:fs";
import os from "node:os";
import { pathToFileURL } from "node:url";
import { DatabaseSync } from "node:sqlite";
import * as provider from "./providers.mjs";
import { createCore } from "./core.mjs";
import { registerOwnPidResolver } from "./proc-guard.mjs";
import {
  storageFolderName,
  listDrives,
  validateParent,
  prepareStorageDir,
  inspectStorage,
  migrateStorage,
  savedParent,
  remember,
} from "./storage.mjs";
const base = import.meta.dirname;
const pkg = JSON.parse(
  fs.readFileSync(path.join(base, "package.json"), "utf8"),
);
const test = process.argv.includes("--parliament-test");
const setupTest = process.argv.includes("--parliament-setup-test");
const execDir = app.isPackaged ? path.dirname(process.execPath) : "";
function resolveInitialStorage() {
  if (setupTest) return null;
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
    const override = process.env.PARLIAMENT_STORAGE_ROOT;
    const status = inspectStorage({
      override,
      saved: override ? "" : savedParent(),
      legacy: ["D:\\", path.dirname(process.execPath)],
    });
    if (!status.ready) return null;
    const { dir, parent, persist } = status.choice;
    if (
      execDir &&
      (dir.toLowerCase() + "\\").startsWith(execDir.toLowerCase() + "\\")
    )
      throw Error("请在程序安装目录外选择数据位置，以便升级时保留数据。");
    prepareStorageDir(dir);
    if (persist) remember(parent);
    return dir;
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
const dir = resolveInitialStorage();
const setupTempDir = dir
  ? ""
  : path.join(os.tmpdir(), "parliament-setup-" + process.pid);
const runtimeRoot = dir || setupTempDir;
const defaultFolder = dir ? path.dirname(dir) : "D:\\";
for (const k of ["userData", "sessionData", "temp", "crashDumps", "logs"]) {
  const folder = path.join(runtimeRoot, k);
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
  sleepBlocker = null,
  generation = 0;
registerOwnPidResolver(() =>
  (app.getAppMetrics?.() || []).map((m) => m.pid).filter(Boolean),
);
function setSleepHold(active) {
  if (test || quitting) return;
  if (active) {
    if (sleepBlocker == null || !powerSaveBlocker.isStarted(sleepBlocker))
      sleepBlocker = powerSaveBlocker.start("prevent-app-suspension");
  } else if (sleepBlocker != null) {
    if (powerSaveBlocker.isStarted(sleepBlocker))
      powerSaveBlocker.stop(sleepBlocker);
    sleepBlocker = null;
  }
}
const home = path.join(base, "web", "index.html"),
  setupPage = path.join(base, "web", "setup.html"),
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
  if (action === "appInfo") {
    return {
      version: pkg.shortVersionWindows || pkg.version,
      productName: pkg.productName || "Parliament",
      electron: process.versions.electron || "",
      node: process.versions.node || "",
      platform: process.platform,
      arch: process.arch,
      packaged: app.isPackaged,
      repoUrl: "https://github.com/m15920080922-afk/Parliament",
    };
  }
  if (action === "storageInfo") {
    return {
      dir,
      parent: defaultFolder,
      folderName: storageFolderName,
      drives: listDrives(),
      override: !!process.env.PARLIAMENT_STORAGE_ROOT,
    };
  }
  if (action === "pickStorageParent") {
    const start =
      typeof p.defaultPath === "string" && fs.existsSync(p.defaultPath)
        ? p.defaultPath
        : defaultFolder;
    return (
      await dialog.showOpenDialog(win, {
        title: "选择数据存储父目录（程序将在其下建立专用子目录）",
        properties: ["openDirectory", "createDirectory"],
        defaultPath: start,
      })
    ).filePaths[0];
  }
  if (action === "switchStorage") {
    if (process.env.PARLIAMENT_STORAGE_ROOT)
      throw Error(
        "当前由环境变量 PARLIAMENT_STORAGE_ROOT 临时指定目录，请先清除该环境变量后再切换。",
      );
    if (test) throw Error("测试模式下不支持切换数据目录");
    const mode = p.mode === "fresh" ? "fresh" : "copy";
    generation++;
    remote?.close();
    remote = null;
    core.stop();
    const res = migrateStorage({
      fromDir: dir,
      toParent: p.parent,
      mode,
      db: core.db,
      execDir,
      persist: true,
      secure: true,
    });
    setTimeout(() => {
      app.relaunch();
      app.quit();
    }, 150);
    return res;
  }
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
  if (action === "openPath") {
    const target = typeof p.path === "string" ? path.resolve(p.path) : "";
    if (!/^[A-Z]:\\/i.test(target) || !fs.existsSync(target))
      throw Error("目录或文件不存在");
    const st = fs.lstatSync(target);
    if (st.isSymbolicLink()) throw Error("不允许直接打开符号链接");
    if (st.isDirectory()) {
      const err = await shell.openPath(target);
      if (err) throw Error("无法打开文件夹");
    } else {
      shell.showItemInFolder(target);
    }
    return;
  }
  if (action === "openExternal") {
    const url = String(p.url || "").trim();
    if (!/^https?:\/\//i.test(url)) throw Error("仅支持打开 HTTP/HTTPS 链接");
    await shell.openExternal(url);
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
    setSleepHold(false);
    alerts?.stop();
    generation++;
    remote?.close();
    core?.shutdown();
  });
  app.on("will-quit", () => core?.db.close());
  app.whenReady().then(async () => {
    if (!dir) {
      Menu.setApplicationMenu(null);
      const cleanupSetup = () => {
        try {
          if (setupTempDir)
            fs.rmSync(setupTempDir, { recursive: true, force: true });
        } catch {}
      };
      const setupWin = new BrowserWindow({
        width: 660,
        height: 590,
        minWidth: 560,
        minHeight: 500,
        resizable: true,
        icon,
        backgroundColor: "#f5f7fb",
        webPreferences: {
          preload: path.join(base, "setup-preload.cjs"),
          sandbox: true,
          contextIsolation: true,
          nodeIntegration: false,
        },
      });
      win = setupWin;
      setupWin.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
      setupWin.webContents.on("will-navigate", (e) => e.preventDefault());
      const checkSetupSender = (e) => {
        if (e.senderFrame.url !== pathToFileURL(setupPage).href)
          throw Error("来源无效");
      };
      ipcMain.handle("setup:info", (e) => {
        checkSetupSender(e);
        return { drives: listDrives(), folderName: storageFolderName };
      });
      ipcMain.handle("setup:browse", async (e, current) => {
        checkSetupSender(e);
        const start =
          typeof current === "string" && fs.existsSync(current) ? current : "D:\\";
        return (
          await dialog.showOpenDialog(setupWin, {
            title: "选择数据存储父目录",
            properties: ["openDirectory", "createDirectory"],
            defaultPath: start,
          })
        ).filePaths[0];
      });
      ipcMain.handle("setup:preview", (e, parent) => {
        checkSetupSender(e);
        try {
          return {
            ok: true,
            ...validateParent(parent, {
              execDir,
              allowExistingDb: true,
              checkWritable: true,
            }),
          };
        } catch (err) {
          return { ok: false, error: err.message };
        }
      });
      ipcMain.handle("setup:confirm", (e, parent) => {
        checkSetupSender(e);
        try {
          const info = validateParent(parent, {
            execDir,
            allowExistingDb: true,
            checkWritable: true,
          });
          if (setupTest) return { ok: true, dryRun: true, ...info };
          prepareStorageDir(info.dir);
          remember(info.parent);
          quitting = true;
          setupWin.destroy();
          cleanupSetup();
          app.relaunch();
          app.exit(0);
          return { ok: true };
        } catch (err) {
          return { ok: false, error: err.message };
        }
      });
      ipcMain.handle("setup:cancel", (e) => {
        checkSetupSender(e);
        quitting = true;
        setupWin.destroy();
        cleanupSetup();
        app.exit(0);
      });
      setupWin.on("closed", () => {
        if (!quitting) {
          cleanupSetup();
          app.exit(0);
        }
      });
      await setupWin.loadFile(setupPage);
      return;
    }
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
      onBusyChange: setSleepHold,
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
    win.webContents.on("context-menu", (_, params) => {
      const items = [];
      if (params.isEditable) {
        items.push(
          { label: "撤销", role: "undo", enabled: params.editFlags.canUndo },
          { label: "重做", role: "redo", enabled: params.editFlags.canRedo },
          { type: "separator" },
          { label: "剪切", role: "cut", enabled: params.editFlags.canCut },
          { label: "复制", role: "copy", enabled: params.editFlags.canCopy },
          { label: "粘贴", role: "paste", enabled: params.editFlags.canPaste },
          { type: "separator" },
          {
            label: "全选",
            role: "selectAll",
            enabled: params.editFlags.canSelectAll,
          },
        );
      } else if (params.selectionText?.trim()) {
        items.push({ label: "复制选中文字", role: "copy" });
      }
      if (items.length) Menu.buildFromTemplate(items).popup({ window: win });
    });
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
    if (!test) {
      void core.refreshModels();
      void core.refreshQuotas();
      void core.checkPendingWebLogins();
      const quotaTimer = setInterval(() => void core.refreshQuotas(), 5*60_000);
      quotaTimer.unref();
      app.once("before-quit", () => clearInterval(quotaTimer));
      void core.call("syncPricing", { applyAccounts: false, backfillCalls: true }).catch(() => {});
    }
  });
}
