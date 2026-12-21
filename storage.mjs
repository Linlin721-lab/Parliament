import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const name = "ParliamentPreviewData";
const key = String.raw`Software\ParliamentPreview`;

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
