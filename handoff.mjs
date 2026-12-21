import fs from "node:fs";
import path from "node:path";
import { isUtf8 } from "node:buffer";
import { inspect } from "./files.mjs";
import { checked } from "./project-read.mjs";
import { isHandoff } from "./path-text.mjs";

export const scope = (m) => JSON.stringify([m?.project?.id, m?.brief?.id]);
export function target(m) {
  if (m?.brief?.path && isHandoff(path.basename(m.brief.path)))
    return m.brief.path;
  return m?.project?.path
    ? path.join(m.project.path, "PROJECT_STATE.md")
    : null;
}
function clean(text, max) {
  const s = String(text || "")
    .replace(/```[\s\S]*?```/g, "[代码略]")
    .replace(/(?:https?:\/\/|sk-|AIza|eyJ)[^\s]+/gi, "[已隐藏]")
    .replace(
      /(password|api[_ -]?key|token|secret|密钥|密码|authorization)\s*[:=：]\s*[^\n]+/gi,
      "[敏感字段略]",
    )
    .replace(/[\x00-\x1f<>]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return s.length > max ? s.slice(0, max - 1) + "…" : s;
}
export function entry(task, who, status, result, next) {
  const summary =
    result.match(/(?:交接摘要|交接小结)[：:]\s*([^\n]+)/)?.[1] || result;
  const follow =
    next ||
    result.match(/(?:下一步|后续建议)[：:]\s*([^\n]+)/)?.[1] ||
    "核对交付结果，确认后在看板验收";
  return {
    time: new Date().toISOString(),
    task: task.id.slice(0, 8),
    title: clean(task.title, 110),
    owner: clean(who, 36),
    status,
    result: clean(summary, 360),
    next: clean(follow, 160),
  };
}
export function appendJournal(memo, record, dir) {
  const file = target(memo);
  if (!file) return null;
  const before = inspect(file);
  if (!before && memo.brief?.path) throw Error("原交接书已移走");
  const root = path.dirname(file);
  checked(root, dir);
  if (before) {
    const { stat } = checked(file, dir);
    if (!stat.isFile() || stat.size > 2 * 1024 * 1024)
      throw Error("交接书过大或非普通文件");
    const raw = fs.readFileSync(file);
    if (!isUtf8(raw) || raw.includes(0)) throw Error("仅支持 UTF-8 交接书");
  }
  const { time, task, title, owner, status, result, next } = record;
  const block = [
    "",
    "",
    "### 议会交接 · " + time + " · " + status,
    "",
    "    任务 " + task + " · " + title,
    "    负责人 " + owner,
    "    进展 " + result,
    "    下一步 " + next,
    "",
  ].join("\n");
  const fd = fs.openSync(file, before ? "a" : "wx");
  try {
    const st = fs.fstatSync(fd);
    if (
      !st.isFile() ||
      st.nlink !== 1 ||
      (before &&
        (st.ino !== before.ino ||
          st.dev !== before.dev ||
          st.size !== before.size ||
          st.mtimeMs !== before.mtimeMs))
    )
      throw Error("交接书已变更");
    fs.writeFileSync(fd, block);
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  return file;
}
