import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { DatabaseSync } from "node:sqlite";

export const storageFolderName = "ParliamentPreviewData";
const name = storageFolderName;
const key = String.raw`Software\ParliamentPreview`;

export function listDrives() {
  const rows = [];
  for (let code = 65; code <= 90; code++) {
    const letter = String.fromCharCode(code);
    const root = letter + ":\\";
    try {
      const s = fs.statfsSync(root);
      const totalBytes = Number(s.blocks) * Number(s.bsize);
      const freeBytes = Number(s.bavail) * Number(s.bsize);
      if (totalBytes > 0)
        rows.push({ letter, root, totalBytes, freeBytes, isSystem: letter === "C" });
    } catch {}
  }
  const nonSystem = rows
    .filter((d) => !d.isSystem)
    .sort((a, b) => b.freeBytes - a.freeBytes);
  const best = nonSystem[0] || [...rows].sort((a, b) => b.freeBytes - a.freeBytes)[0];
  return rows.map((d) => ({ ...d, recommended: !!best && d.root === best.root }));
}

export function validateParent(
  input,
  { execDir = "", allowExistingDb = true, exists = fs.existsSync, checkWritable = false } = {},
) {
  if (typeof input !== "string" || !/^[a-z]:[\\/]/i.test(input.trim()))
    throw Error("请选择带盘符的本地文件夹");
  const parent = path.resolve(input.trim());
  const dir = path.join(parent, name);
  if (
    execDir &&
    (dir.toLowerCase() + "\\").startsWith(path.resolve(execDir).toLowerCase() + "\\")
  )
    throw Error("请在程序安装目录外选择数据位置，以便升级时保留数据。");
  if (exists(parent)) {
    const st = fs.lstatSync(parent);
    if (!st.isDirectory() || st.isSymbolicLink())
      throw Error("所选位置必须是本地普通文件夹");
    if (fs.realpathSync.native(parent).toLowerCase() !== parent.toLowerCase())
      throw Error("数据位置不可为符号链接或重定向目录");
  }
  const hasExistingDb = exists(path.join(dir, "parliament.db"));
  if (exists(dir)) {
    const st = fs.lstatSync(dir);
    if (!st.isDirectory() || st.isSymbolicLink())
      throw Error("目标路径已存在同名非目录项或链接，请另选位置。\n" + dir);
    if (fs.realpathSync.native(dir).toLowerCase() !== dir.toLowerCase())
      throw Error("数据目录不可为链接");
    if (!hasExistingDb && fs.readdirSync(dir).length)
      throw Error(
        "所选位置已有同名非空文件夹，未检测到议会数据库。请另选位置。\n" + dir,
      );
    if (hasExistingDb && !allowExistingDb)
      throw Error("目标位置已存在议会数据库，避免覆盖已有记录，请另选空目录。\n" + dir);
  }
  if (checkWritable) {
    const probeRoot = exists(dir) ? dir : parent;
    if (!exists(probeRoot)) throw Error("所选父目录不存在，请重新选择");
    const probe = path.join(probeRoot, ".parliament-write-test-" + process.pid + "-" + Date.now());
    try {
      const fd = fs.openSync(probe, "wx");
      fs.closeSync(fd);
      fs.unlinkSync(probe);
    } catch {
      throw Error("所选目录没有写入权限，请重新选择可写的文件夹。\n" + probeRoot);
    }
  }
  return { parent, dir, hasExistingDb };
}

export function prepareStorageDir(dir) {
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
  return dir;
}

export function inspectStorage({ override, saved, legacy = [], exists = fs.existsSync }) {
  const hasDb = (root) => exists(path.join(root, name, "parliament.db"));
  if (!override && !saved && !legacy.find(hasDb)) return { ready: false };
  return {
    ready: true,
    choice: resolveStorage({ override, saved, legacy, exists, pick: () => "" }),
  };
}

export function migrateStorage({
  fromDir,
  toParent,
  mode = "copy",
  db,
  execDir = "",
  persist = true,
  secure = true,
}) {
  if (!["copy", "fresh"].includes(mode)) throw Error("无效的切换模式");
  const info = validateParent(toParent, {
    execDir,
    allowExistingDb: mode === "fresh",
    checkWritable: true,
  });
  if (path.resolve(fromDir).toLowerCase() === info.dir.toLowerCase())
    throw Error("目标目录与当前数据目录相同");
  if (secure) prepareStorageDir(info.dir);
  else fs.mkdirSync(info.dir, { recursive: true });
  if (mode === "copy") {
    const destDb = path.join(info.dir, "parliament.db");
    db.prepare("VACUUM INTO ?").run(destDb);
    const verify = new DatabaseSync(destDb, { readOnly: true });
    try {
      if (verify.prepare("PRAGMA integrity_check").get().integrity_check !== "ok")
        throw Error("新目录数据库完整性校验未通过");
    } finally {
      verify.close();
    }
    for (const sub of ["accounts", "backups"]) {
      const srcSub = path.join(fromDir, sub);
      if (fs.existsSync(srcSub))
        fs.cpSync(srcSub, path.join(info.dir, sub), { recursive: true });
    }
    const muteFile = path.join(fromDir, "mute-message-sound");
    if (fs.existsSync(muteFile))
      fs.copyFileSync(muteFile, path.join(info.dir, "mute-message-sound"));
  }
  if (persist) remember(info.parent);
  return { ...info, mode, backupDir: fromDir };
}

// Resolve storage before Electron initializes Chromium's profile and caches.
function windows(script, interactive = false) {
  return execFileSync(
    path.join(
      process.env.SystemRoot,
      "System32",
      "WindowsPowerShell",
      "v1.0",
      "powershell.exe",
    ),
    [
      "-NoProfile",
      "-WindowStyle",
      "Hidden",
      "-NonInteractive",
      "-STA",
      "-EncodedCommand",
      Buffer.from(
        "$ErrorActionPreference='Stop';[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false);" +
          script,
        "utf16le",
      ).toString("base64"),
    ],
    {
      encoding: "utf8",
      windowsHide: !interactive,
      stdio: ["ignore", "pipe", "pipe"],
    },
  ).trimEnd();
}
export function savedParent() {
  return windows(
    `[Microsoft.Win32.Registry]::GetValue('HKEY_CURRENT_USER\\` +
      key +
      `','StorageRoot','')`,
  );
}
export function remember(parent) {
  execFileSync(
    path.join(process.env.SystemRoot, "System32", "reg.exe"),
    [
      "add",
      "HKCU\\" + key,
      "/v",
      "StorageRoot",
      "/t",
      "REG_SZ",
      "/d",
      parent,
      "/f",
    ],
    { windowsHide: true },
  );
}
export function pickParent() {
  return windows(
    String.raw`
    Add-Type -AssemblyName System.Windows.Forms
    $shell=New-Object -ComObject Shell.Application
    while($true){
      $folder=$shell.BrowseForFolder(0,'议会 · 选择聊天记录、账号与备份的存储位置。取消将退出。',0x41,0)
      if(!$folder){break}
      $parent=$folder.Self.Path
      if($parent -notmatch '^[a-z]:\\'){continue}
      $target=Join-Path $parent 'ParliamentPreviewData'
      $answer=[Windows.Forms.MessageBox]::Show("数据将保存在以下目录："+[Environment]::NewLine+$target+[Environment]::NewLine+"确认使用？选择「否」可重新选择。",'议会 · 确认数据目录','YesNoCancel','Question')
      if($answer -eq 'Yes'){$parent;break}
      if($answer -eq 'Cancel'){break}
    }
  `,
    true,
  );
}
export function resolveStorage({
  override,
  saved,
  pick,
  legacy,
  exists = fs.existsSync,
}) {
  let parent = override || saved;
  const hasDb = (root) => exists(path.join(root, name, "parliament.db"));
  if (!parent) parent = legacy.find(hasDb) || pick();
  if (!parent) return null;
  if (!/^[a-z]:[\\/]/i.test(parent)) throw Error("请选择带盘符的本地文件夹");
  parent = path.resolve(parent);
  const dir = path.join(parent, name);
  if (!override && saved && !exists(dir))
    throw Error("原数据目录不可用，请检查磁盘连接和目录权限后重试。\n" + dir);
  if (exists(dir) && !hasDb(parent) && fs.readdirSync(dir).length)
    throw Error(
      "所选位置已有同名非空文件夹，未检测到议会数据库。请另选位置。\n" + dir,
    );
  return { dir, parent, persist: !override && !saved };
}
