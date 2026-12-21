import { spawn } from "node:child_process";
import { mkdirSync, realpathSync } from "node:fs";
import path from "node:path";
import { createInterface } from "node:readline";
const exe =
  process.env.PARLIAMENT_AGY_PATH || "D:\\Programs\\ParliamentCLI\\agy.exe";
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
  { home, account, signal, onStatus, onDelta, prompt },
  op,
) {
  const cwd = path.join(home, "empty");
  mkdirSync(cwd, { recursive: true });
  if (
    !/^[A-BD-Z]:\\/i.test(cwd) ||
    realpathSync.native(cwd).toLowerCase() !== cwd.toLowerCase()
  )
    throw Error("账号目录无效");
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
  async function invoke(args, input) {
    signal.throwIfAborted();
    const child = spawn(
      exe,
      ["--no-server", "--settings", JSON.stringify(settings), ...args],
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
      if (
        v.event === "step_update" &&
        v.step_update?.step_type === "agent_response" &&
        v.step_update.text_delta
      )
        onDelta?.(v.step_update.text_delta);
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
  if (account.model) args.push("--model", account.model);
  if (account.effort) args.push("--effort", account.effort);
  const input =
    JSON.stringify({
      event: "user",
      message: {
        content: [
          { type: "text", text: "仅以文本回答，不使用内置工具。\n" + prompt },
        ],
      },
    }) + "\n";
  return parseResult(await invoke(args, input));
}
