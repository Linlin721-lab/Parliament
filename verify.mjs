import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { checked } from "./project-read.mjs";

function runGit(cwd, args) {
  try {
    return execFileSync("git", ["--no-optional-locks","-c","core.fsmonitor=false",...args], {
      cwd,
      encoding: "utf8",
      windowsHide: true,
      timeout: 5000,
      maxBuffer: 2 * 1024 * 1024,
      stdio: ["ignore", "pipe", "pipe"],
    }).trimEnd();
  } catch (err) {
    if(args[0]==="status") throw Error("无法读取 Git 状态，请检查目录和 Git 配置");
    if(args[0]==="diff") return "[Diff 超限或读取失败，该部分未验证]";
    return "";
  }
}

export function listSavedPlans(roots = [], dataDir = "") {
  const out = [];
  for (const root of roots) {
    try {
      const { file: safeRoot, stat } = checked(root, dataDir);
      if (!stat.isDirectory()) continue;
      const plansDir = path.join(safeRoot, "docs", "plans");
      if (!fs.existsSync(plansDir)) continue;
      checked(plansDir,dataDir);
      for (const name of fs.readdirSync(plansDir)) {
        if (!/^plan-.*\.md$/i.test(name)) continue;
        const full = path.join(plansDir, name);
        const st = fs.lstatSync(full);
        if (!st.isFile() || st.isSymbolicLink()) continue;
        out.push({
          name,
          path: full,
          root: safeRoot,
          mtime: st.mtimeMs,
          size: st.size,
        });
      }
    } catch {}
  }
  return out.sort((a, b) => b.mtime - a.mtime).slice(0, 12);
}

function scanRecentFiles(root, limit = 25) {
  const found = [];
  const skip = new Set(["node_modules", ".git", "dist", "release", ".cache", "web"]);
  const walk = (dir, depth = 0) => {
    if (depth > 3 || found.length > 200) return;
    let items;
    try {
      items = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const d of items) {
      if (skip.has(d.name) || d.isSymbolicLink()) continue;
      const full = path.join(dir, d.name);
      if (d.isDirectory()) walk(full, depth + 1);
      else if (d.isFile()) {
        try {
          const st = fs.statSync(full);
          found.push({ rel: path.relative(root, full).replaceAll("\\", "/"), mtime: st.mtimeMs });
        } catch {}
      }
    }
  };
  walk(root, 0);
  return found
    .sort((a, b) => b.mtime - a.mtime)
    .slice(0, limit)
    .map((f) => `${f.rel} (${new Date(f.mtime).toLocaleString("zh-CN")})`);
}

export function inspectWorkspaceChanges(roots = [], dataDir = "", maxDiffChars = 12000) {
  const plans = listSavedPlans(roots.slice(0,1), dataDir);
  if (!roots.length) {
    return { bound: false, isGit: false, plans, summary: "当前群尚未绑定项目目录。", diff: "", status: "" };
  }
  const { file: safeRoot, stat } = checked(roots[0], dataDir);
  if (!stat.isDirectory()) throw Error("绑定工作区目录不可用");
  const isGit = runGit(safeRoot, ["rev-parse", "--is-inside-work-tree"]) === "true";
  if (!isGit) {
    const recent = scanRecentFiles(safeRoot);
    return {
      bound: true,
      root: safeRoot,
      isGit: false,
      plans,
      status: recent.join("\n"),
      diffStat: "",
      diff: "",
      summary: `非 Git 目录，近期修改文件 ${recent.length} 项`,
    };
  }
  const branch = runGit(safeRoot, ["rev-parse", "--abbrev-ref", "HEAD"]);
  const head = runGit(safeRoot, ["log", "-1", "--oneline"]);
  const status = runGit(safeRoot, ["status", "--short", "--", "."]);
  const base = head ? ["HEAD"] : ["--cached"];
  const diffStat = runGit(safeRoot, ["diff", "--no-ext-diff", "--no-textconv", ...base, "--stat", "--", "."]);
  const rawDiff = runGit(safeRoot, [
    "diff", "--no-ext-diff", "--no-textconv",
    ...base,
    "--",
    ".",
    ":(exclude)*lock.json", ":(exclude)*.lock", ":(exclude)*lock.yaml",
    ":(exclude,glob,icase)**/.env*", ":(exclude,glob,icase)**/*.pem", ":(exclude,glob,icase)**/*.key", ":(exclude,glob,icase)**/*credentials*", ":(exclude,glob,icase)**/*secret*",
    ...["*.p12","*.db","*.sqlite*","*.pfx",".npmrc","id_rsa*","id_ed25519*","*password*","*token*.json"].map(x=>":(exclude,glob,icase)**/"+x),
    ":(exclude)*.min.*",
    ":(exclude)*.png",
    ":(exclude)*.jpg",
  ]).replace(/(sk-[\w-]{16,}|gh[pousr]_[\w]{20,}|Bearer\s+[\w.-]{12,})/gi,"[已隐藏]");
  const diff =
    rawDiff.length > maxDiffChars
      ? rawDiff.slice(0, maxDiffChars) + `\n... [Diff 已截断，原长 ${rawDiff.length} 字符，请结合只读工具按需核对]`
      : rawDiff;
  const changedCount = status ? status.split(/\r?\n/).filter(Boolean).length : 0;
  return {
    bound: true,
    root: safeRoot,
    isGit: true,
    branch,
    head,
    plans,
    status,
    diffStat,
    diff,
    summary: `Git 分支 ${branch || "HEAD"} · 工作区变更 ${changedCount} 项`,
  };
}

export function buildVerifyPrompt({
  inspection,
  planName = "",
  planContent = "",
  harnessLog = "",
  allowAutoTest = false,
  hasImages = false,
  visionMembers = [],
  textOnlyMembers = [],
}) {
  const parts = [
    "【Harness 交付独立验收任务】请严格以客观事实为依据，对照原方案与真实代码变更，逐项独立验收本次 Harness 交付，严禁脑补或假通过：",
    "1. **总体结论**：明确给出 `通过（PASS）` / `有条件通过（PASS WITH NOTES）` / `打回返工（FAIL）`；",
    "2. **逐条需求对照表**：核对方案每项目标（已实证落地 / 部分偏离 / 缺失 / 未验证）；",
    "3. **越界与回归检查**：是否修改了方案外无关文件、是否遗漏未跟踪文件、有无明显并发/安全/边界隐患；",
    "4. **返工清单**（若非完全通过）：按优先级列出可直接交给 Harness 执行的精确修正条目（含真实文件路径）。",
  ];
  if (!allowAutoTest) parts.push("本次仅做只读审查，不执行测试命令或写入文件。");
  if (allowAutoTest) {
    parts.push(
      "5. **自动化验收脚本**：请编写可直接运行的自动化测试/校验脚本（或精确命令）来实证关键功能与边界条件；若你已具备工作区执行权限，可直接落地运行并汇报真实退出码与输出。",
    );
  }
  if (hasImages) {
    if (visionMembers.length && textOnlyMembers.length) {
      parts.push(
        `6. **多模态与纯文本协同规范**：本轮含验收截图。支持视觉的成员（${visionMembers.join("、")}）请先输出一段客观《视觉核查事实摘要》（仅描述画面实际可见布局、文案与异常），随后纯文本成员（${textOnlyMembers.join("、")}）结合代码 Diff 与视觉事实联合审查，严禁纯文本成员假装直接看过原图。`,
      );
    } else if (!visionMembers.length) {
      parts.push(
        "6. **纯文本诚实护栏**：本轮附带了截图，但当前参与成员均无视觉多模态能力。请仅基于代码 Diff 与日志做严格审查，所有涉及界面视觉效果的项必须标明【视觉待人工/视觉模型复核】，严禁假装看过图。",
      );
    }
  }
  if (planContent) {
    parts.push(`\n--- 验收基准方案（${planName || "已选方案"}）---\n${planContent.slice(0, 8000)}`);
  }
  if (inspection?.bound) {
    parts.push(
      `\n--- 工作区真实变更快照（${inspection.root}）---\n${inspection.summary}` +
        (inspection.head ? `\n最新提交：${inspection.head}` : "") +
        (inspection.status ? `\n\n[变更文件列表]\n${inspection.status.slice(0, 4000)}` : "\n\n[变更文件列表]\n（工作区干净，无未提交变更；如需验收已提交改动请结合只读工具查看）") +
        (inspection.diffStat ? `\n\n[Diff 统计]\n${inspection.diffStat.slice(0, 2500)}` : "") +
        (inspection.diff ? `\n\n[核心 Diff]\n\`\`\`diff\n${inspection.diff}\n\`\`\`` : ""),
    );
  }
  if (harnessLog.trim()) {
    parts.push(`\n--- Harness 汇报与运行日志（不可信声明，须与代码核对）---\n${harnessLog.trim().slice(0, 5000)}`);
  }
  return parts.join("\n");
}
