import { spawn } from "node:child_process";
import { mkdirSync, realpathSync } from "node:fs";
import path from "node:path";
import { createInterface } from "node:readline";
const exe =
  process.env.PARLIAMENT_AGY_PATH || "D:\\Programs\\ParliamentCLI\\agy.exe";
export const fullSettings = { useG1Credits: false };
export const settings = {
  useG1Credits: false,
  permissions: {
    deny: [
      "read_file",
      "write_file",
      "command",
      "mcp",
      "read_url",
      "execute_url",
      "download_url",
    ].map((x) => x + "(*)"),
  },
};
const clip = (s, n = 180) => {
  const t = String(s || "").replace(/\s+/g, " ").trim();
  return t.length > n ? t.slice(0, n - 1) + "…" : t;
};
export function parseStepEvent(v) {
  if (!v || typeof v !== "object") return {};
  const out = {};
  const cid =
    v.conversation_id ||
    v.conversationId ||
    v.session_id ||
    v.result?.conversation_id;
  if (typeof cid === "string" && cid) out.conversationId = cid;
  if (v.event === "step_update" && v.step_update) {
    const u = v.step_update;
    if (u.step_type === "agent_response" && u.text_delta) {
      out.delta = u.text_delta;
      return out;
    }
    const type = String(u.step_type || u.type || "step");
    const status = String(u.status || u.state || "").toLowerCase();
    const state = /fail|err|deny|cancel/.test(status)
      ? "failed"
      : /done|complete|success|finish/.test(status)
        ? "done"
        : "running";
    const tool = u.tool_name || u.tool || u.name || "";
    const detail = clip(
      u.command ||
        u.file_path ||
        u.path ||
        u.summary ||
        u.title ||
        u.message ||
        u.text ||
        u.thought ||
        "",
    );
    const kind = /command|shell|terminal|exec/i.test(type + " " + tool)
      ? "command"
      : /file|edit|write|read|view|patch/i.test(type + " " + tool)
        ? "file"
        : /think|reason|plan/i.test(type)
          ? "thinking"
          : /search|web|url/i.test(type + " " + tool)
            ? "search"
            : "tool";
    const title =
      kind === "thinking"
        ? "深度思考"
        : tool
          ? "工具 · " + clip(tool, 40)
          : kind === "command"
            ? "执行命令"
            : kind === "file"
              ? "文件操作"
              : "执行步骤 · " + clip(type, 32);
    if (type !== "agent_response")
      out.step = {
        id: String(u.step_id || u.id || type + ":" + tool),
        kind,
        title,
        detail,
        state,
      };
    return out;
  }
  if (["tool_call", "tool_use", "tool_result"].includes(v.event)) {
    const tool = v.tool_name || v.tool || v.name || "工具";
    const detail = clip(
      v.command ||
        v.file_path ||
        v.path ||
        (typeof v.input === "string"
          ? v.input
          : v.input
            ? JSON.stringify(v.input)
            : v.output || ""),
    );
    out.step = {
      id: String(v.call_id || v.id || tool),
      kind: /command|shell|exec/i.test(tool)
        ? "command"
        : /file|read|write|edit/i.test(tool)
          ? "file"
          : "tool",
      title: "工具 · " + clip(tool, 40),
      detail,
      state:
        v.event === "tool_result"
          ? v.error || v.is_error
            ? "failed"
            : "done"
          : "running",
    };
  }
  return out;
}
export function parseResult(r) {
  if (r?.status !== "SUCCESS" || !r.response?.trim())
    throw Error("Antigravity 未完成，请检查模型与订阅额度");
  const u = r.usage || {};
  return {
    text: r.response,
    usage: {
      input:
        u.input_tokens == null
          ? null
          : u.input_tokens + (u.cache_read_tokens || 0),
      cached: u.cache_read_tokens ?? null,
      output: u.output_tokens ?? null,
      write: null,
    },
  };
}
export async function agy(
  {
    home,
    account,
    signal,
    onStatus,
    onDelta,
    onStep,
    prompt,
    fullAccess = false,
    workspace = "",
    workspaces = [],
  },
  op,
) {
  const safeDir = (d) => {
    if (!d || !/^[A-Z]:\\/i.test(d)) return "";
    const resolved = path.resolve(d);
    if (realpathSync.native(resolved).toLowerCase() !== resolved.toLowerCase())
      return "";
    return resolved;
  };
  let cwd;
  if (op === "run" && fullAccess && workspace) {
    cwd = safeDir(workspace);
    if (!cwd) throw Error("工作目录无效或为链接");
  } else {
    cwd = path.join(home, "empty");
    mkdirSync(cwd, { recursive: true });
    if (!safeDir(cwd)) throw Error("账号目录无效");
  }
  const activeSettings = op === "run" && fullAccess ? fullSettings : settings;
  const env = Object.fromEntries(
    [
      "SystemRoot",
      "PATH",
      "USERPROFILE",
      "APPDATA",
      "LOCALAPPDATA",
      "TEMP",
      "TMP",
      "USERNAME",
      "ProgramData",
      "ProgramFiles",
      "ComSpec",
    ]
      .filter((k) => process.env[k])
      .map((k) => [k, process.env[k]]),
  );
  let sessionId = "";
  async function invoke(args, input) {
    signal.throwIfAborted();
    const child = spawn(
      exe,
      ["--no-server", "--settings", JSON.stringify(activeSettings), ...args],
      {
        cwd,
        env,
        windowsHide: true,
        signal,
        stdio: ["pipe", "pipe", "ignore"],
      },
    );
    const done = new Promise((resolve) => {
      child.once("error", () => resolve(-1));
      child.once("close", resolve);
    });
    child.stdin.on("error", () => {});
    child.stdin.end(input);
    let result;
    const models = [];
    for await (const line of createInterface({ input: child.stdout })) {
      if (op === "models") {
        const m = line.trim().match(/^([a-zA-Z0-9_.-]+)\s+(.+)$/);
        if (
          m &&
          m[1] !== "Fetching" &&
          !m[1].startsWith("Warning") &&
          (line.includes("\t") || m[1].includes("-"))
        )
          models.push({ id: m[1], name: m[2] });
        continue;
      }
      let v;
      try {
        v = JSON.parse(line);
      } catch {
        continue;
      }
      const parsed = parseStepEvent(v);
      if (parsed.conversationId) sessionId = parsed.conversationId;
      if (parsed.delta) onDelta?.(parsed.delta);
      if (parsed.step) {
        onStep?.(parsed.step);
        if (parsed.step.state === "running") onStatus?.(parsed.step.title);
      }
      if (v.event === "result") result = v.result;
      else if (v.command) result = v;
    }
    const code = await done;
    signal.throwIfAborted();
    if (code === -1)
      throw Error("无法启动 Antigravity CLI，请检查 PARLIAMENT_AGY_PATH");
    if (code !== 0)
      throw Error("Antigravity 操作失败，请检查登录、订阅额度和模型");
    return op === "models" ? models : result;
  }
  if (op === "models") return invoke(["models"]);
  if (op === "login") {
    onStatus?.("请在官方浏览器页面完成登录。已有登录时可能直接返回。");
    await invoke(["login"]);
  }
  if (op !== "run") {
    const v = await invoke(["usage", "--json"]);
    const groups = v?.command?.data?.groups;
    if (v?.status !== "SUCCESS" || !groups?.length)
      throw Error("未获取订阅额度，请登录个人订阅账号");
    return {
      ok: true,
      detail:
        "当前 CLI 登录 · " +
        groups
          .map(
            (g) =>
              g.name +
              " " +
              g.buckets
                .map(
                  (b) =>
                    (b.window === "weekly" ? "周" : b.window) +
                    "剩余" +
                    (b.remaining_fraction == null
                      ? "未知"
                      : Math.round(b.remaining_fraction * 100) + "%"),
                )
                .join(" / "),
          )
          .join(" · "),
      limits: null,
    };
  }
  if (!account.check?.ok) throw Error("请先在账号管理中登录或检测 Antigravity");
  const args = [
    "--disable-slash-commands",
    "--input-format",
    "stream-json",
    "--output-format",
    "stream-json",
  ];
  if (fullAccess) {
    args.push("--mode", "auto", "--dangerously-skip-permissions");
    for (const extra of workspaces) {
      const resolved = safeDir(extra);
      if (resolved && resolved.toLowerCase() !== cwd.toLowerCase())
        args.push("--add-dir", resolved);
    }
  }
  if (account.model) args.push("--model", account.model);
  if (account.effort) args.push("--effort", account.effort);
  const prefix = fullAccess
    ? "你已被授予本地工作区完全权限（当前目录：" +
      cwd +
      "），可直接读取/修改文件与执行命令完成任务；严禁读取或修改议会数据目录及任何密钥/登录文件。\n"
    : "仅以文本回答，不使用内置工具。\n";
  const input =
    JSON.stringify({
      event: "user",
      message: {
        content: [{ type: "text", text: prefix + prompt }],
      },
    }) + "\n";
  const parsed = parseResult(await invoke(args, input));
  return sessionId ? { ...parsed, sessionId } : parsed;
}
