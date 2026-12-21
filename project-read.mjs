import { isHandoff } from "./path-text.mjs";
import path from "node:path";
import fs from "node:fs";
import { readSelected } from "./reader.mjs";
import { legal, inspect, inside } from "./files.mjs";

const allowed = (n) =>
  legal(n) &&
  !/^(?:\.gemini|\.config|\.azure|\.kube|\.gnupg|\.docker|\.cache|\.venv|node_modules|\.svn|\.hg|\.idea|\.vscode|\.cursor|AppData|Codex Account Manager|Parliament(?:Preview)?Data|\.gitconfig|\.npm|\.yarn|\.pypirc|\.git-credentials|.*\.(?:p12|kdbx|sqlite3?|db|jks|der|ppk)|(?:secrets?|credentials?|tokens?|passwords?|service[-_]?account)(?:\..*)?)$/i.test(
    n,
  );
export function checked(input, data) {
  if (
    typeof input !== "string" ||
    !/^[a-z]:[\\/]/i.test(input) ||
    input.length > 2048
  )
    throw Error("需要本地绝对路径");
  const file = input.replaceAll("/", "\\").replace(/\\+$/, "");
  const names = file.slice(3).split("\\");
  if (
    !names.every(allowed) ||
    /^(windows|program files( \(x86\))?|programdata|system volume information|\$recycle.bin)$/i.test(
      names[0],
    ) ||
    (/^users$/i.test(names[0]) && names.length < 3) ||
    inside(data, file) ||
    inside(file, data)
  )
    throw Error("不允许分享此目录、磁盘根目录或敏感路径");
  let current = file.slice(0, 3),
    stat;
  for (const name of names) {
    current = path.join(current, name);
    stat = inspect(current);
    if (!stat) throw Error("路径不存在，请核对路径，或将路径单独放一行");
  }
  return { file, stat };
}
function handoffFiles(dir) {
  const found = [];
  const stream = fs.opendirSync(dir);
  try {
    for (let e; (e = stream.readSync());)
      if (e.isFile() && allowed(e.name) && isHandoff(e.name))
        found.push(e.name);
  } finally {
    stream.closeSync();
  }
  return found.sort(
    (a, b) =>
      Number(/^PROJECT_STATE\.md$/i.test(b)) -
        Number(/^PROJECT_STATE\.md$/i.test(a)) || a.localeCompare(b),
  );
}
export function describe(input, data) {
  try {
    const { file, stat } = checked(input, data);
    return {
      file,
      folder: stat.isDirectory(),
      name: path.basename(file),
      handoff: stat.isDirectory()
        ? handoffFiles(file)[0]
        : isHandoff(file)
          ? path.basename(file)
          : undefined,
    };
  } catch (e) {
    throw Error(e.code ? "无法访问本地路径" : e.message);
  }
}
function listing(dir, data, offset = 0) {
  const entries = [];
  const stream = fs.opendirSync(dir);
  let seen = 0;
  try {
    for (let entry; (entry = stream.readSync());) {
      if (!allowed(entry.name) || entry.isSymbolicLink()) continue;
      if (seen++ < offset) continue;
      if (entries.length >= 60) return { entries, next: seen - 1 };
      try {
        const { stat } = checked(path.join(dir, entry.name), data);
        entries.push(entry.name + (stat.isDirectory() ? "/" : ""));
      } catch {}
    }
  } finally {
    stream.closeSync();
  }
  return { entries, next: null };
}
export async function preparePath(input, data) {
  const { file, folder, name } = describe(input, data);
  if (!folder) {
    const result = await readSelected(file, data);
    if (isHandoff(name) && result.length > 40000) {
      const tail = await readSelected(file, data, result.length - 8900);
      result.text = result.text.slice(0, 31000) + "\n[中间省略]\n" + tail.text;
    }
    return {
      context: {
        name,
        text: result.text,
        truncated: result.length > result.text.length,
      },
    };
  }
  const context = { name, ...listing(file, data), intro: [] };
  for (const n of [
    ...handoffFiles(file).slice(0, 1),
    "README.md",
    "package.json",
    "pyproject.toml",
    "Cargo.toml",
    "go.mod",
    "README.txt",
  ]) {
    if (context.intro.length === 2) break;
    try {
      const child = path.join(file, n);
      const { stat } = checked(child, data);
      if (!stat.isFile() || stat.size > (isHandoff(n) ? 2097152 : 262144))
        continue;
      const text = new TextDecoder("utf-8", { fatal: true }).decode(
        fs.readFileSync(child),
      );
      if (!text.includes("\0")) {
        const limit = isHandoff(n, text) ? 40000 : 3500;
        context.intro.push({
          name: n,
          excerpt:
            isHandoff(n, text) && text.length > limit
              ? text.slice(0, 31000) + "\n[中间省略]\n" + text.slice(-8900)
              : text.slice(0, limit),
          truncated: text.length > limit,
        });
      }
    } catch {}
  }
  return { root: file, context };
}
export async function projectRead(root, op, data) {
  if (!root || !["project.list", "project.read"].includes(op.action))
    throw Error("本轮未授权项目读取");
  const rel = op.path ?? "";
  if (
    typeof rel !== "string" ||
    rel.length > 1500 ||
    (rel && !rel.split(/[\\/]/).every(allowed))
  )
    throw Error("请使用项目内相对路径");
  const target = path.join(root, rel);
  if (!inside(root, target)) throw Error("超出授权目录");
  const { stat } = checked(target, data);
  const offset =
    Number.isSafeInteger(op.offset) && op.offset >= 0 ? op.offset : 0;
  if (op.action === "project.list") {
    if (!stat.isDirectory()) throw Error("不是目录");
    return { path: rel, ...listing(target, data, offset) };
  }
  if (!stat.isFile()) throw Error("请选择文件");
  const out = await readSelected(target, data, offset);
  const content = out.text.slice(0, 8500);
  return {
    path: rel,
    content,
    offset,
    total: out.length,
    next: offset + content.length < out.length ? offset + content.length : null,
  };
}
