import fs from "node:fs";
import path from "node:path";
import { checked } from "./project-read.mjs";
export { formatHarnessPrompt } from "./orders.mjs";

export function extractMentionWindow(text, member, maxLen = 3600) {
  const s = String(text || "");
  if (s.length <= maxLen) return s;
  const needles = [
    member?.id ? "@[" + member.id + "]" : "",
    member?.handle ? "@" + member.handle : "",
    member?.name ? "@" + member.name : "",
  ].filter(Boolean);
  let hit = -1;
  for (const n of needles) {
    const idx = s.lastIndexOf(n);
    if (idx > hit) hit = idx;
  }
  const headLen = Math.floor(maxLen * 0.45);
  const tailLen = Math.floor(maxLen * 0.3);
  if (hit >= headLen && hit < s.length - tailLen) {
    const winLen = maxLen - headLen - tailLen - 36;
    const start = Math.max(headLen, hit - Math.floor(winLen * 0.4));
    const end = Math.min(s.length - tailLen, start + winLen);
    return (
      s.slice(0, headLen) +
      "\n[中间省略]\n" +
      s.slice(start, end) +
      "\n[中间省略]\n" +
      s.slice(-tailLen)
    );
  }
  return s.slice(0, Math.floor(maxLen * 0.65)) + "\n[中间省略]\n" + s.slice(-Math.floor(maxLen * 0.32));
}

export function buildPackInstruction(focus = "") {
  const extra = String(focus || "").trim();
  return [
    "请将本会话前面的讨论收敛为一份【可直接交给 Harness（Antigravity / Codex / DSH）执行的终版实施方案】，要求零废话、可执行、只基于已核对的事实：",
    "1. **目标与范围**：明确要做什么，以及明确不做项；",
    "2. **硬约束与红线**：架构边界、兼容性、安全与禁止触碰的目录/文件；",
    "3. **涉及文件与核对事实**：列出真实文件路径、关键模块与当前状态（未核对的明确标【待核对】）；",
    "4. **分步实施清单**：按执行顺序列出每一步的改动点与关键细节；",
    "5. **验收标准**：明确构建、单测与真实入口验证方式。",
    extra ? "\n本次重点关注：" + extra : "",
  ]
    .filter(Boolean)
    .join("\n");
}

export function savePlanToWorkspace({ content, title = "", roots = [], dataDir, rootIndex = 0 }) {
  const body = String(content || "").trim();
  if (!body) throw Error("方案内容为空");
  const targetRoot = roots[rootIndex] || roots[0];
  if (!targetRoot) throw Error("请先绑定至少一个项目目录，或使用右键另存为");
  const { file: safeRoot, stat } = checked(targetRoot, dataDir);
  if (!stat.isDirectory()) throw Error("绑定目录不可用");
  const plansDir = path.join(safeRoot, "docs", "plans");
  fs.mkdirSync(plansDir, { recursive: true });
  const realPlans = fs.realpathSync.native(plansDir);
  if (!realPlans.toLowerCase().startsWith(safeRoot.toLowerCase() + "\\"))
    throw Error("目标目录异常，拒绝写入");
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
  const slug = String(title || "plan")
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, "")
    .replace(/\s+/g, "-")
    .slice(0, 36)
    .replace(/^-+|-+$/g, "") || "plan";
  let fileName = `plan-${stamp}-${slug}.md`;
  let dest = path.join(realPlans, fileName);
  let seq = 2;
  while (fs.existsSync(dest)) {
    fileName = `plan-${stamp}-${slug}-${seq++}.md`;
    dest = path.join(realPlans, fileName);
  }
  fs.writeFileSync(dest, body + "\n", "utf8");
  return {
    path: dest,
    relative: path.relative(safeRoot, dest).replaceAll("\\", "/"),
    harnessHint: `请先阅读 ${dest} 中的实施方案，核对相关源码后严格按方案实施并完成验收。`,
  };
}
