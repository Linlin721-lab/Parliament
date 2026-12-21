import {webRequest} from "./gemini-web.mjs";
import { agy } from "./agy.mjs";
import { withCam, discover, cleanCamTemp } from "./cam.mjs";
export { discover, cleanCamTemp };
import { customRun, customModels, customCheck } from "./custom.mjs";
import {
  killProcessTree,
  createStderrTail,
  createDeltaCoalescer,
} from "./proc-guard.mjs";
import { spawn, execFile } from "node:child_process";
import { createInterface } from "node:readline";
import { promisify } from "node:util";
import { mkdir, realpath, access, writeFile, rm } from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";

const DS = "https://api.deepseek.com";
const GEM = "https://generativelanguage.googleapis.com/v1beta";
const missing = () => ({
  input: null,
  output: null,
  cached: null,
  write: null,
});

function api(account) {
  const google = account.provider === "google";
  if (!google && account.provider !== "deepseek") throw Error("未知供应商");
  if (!account.key?.trim()) throw Error("请先配置 API Key");
  if (!/^[!-~]+$/.test(account.key.trim())) throw Error("API Key 格式无效");
  const model =
    account.model?.trim() ||
    (google ? "gemini-3.5-flash-lite" : "deepseek-flash");
  if (!/^[a-zA-Z0-9_.-]+$/.test(model) || model.startsWith("."))
    throw Error("模型名称无效");
  const headers = google
    ? { "x-goog-api-key": account.key.trim() }
    : { Authorization: "Bearer " + account.key.trim() };
  return { google, model, headers };
}
async function request(url, options) {
  const res = await fetch(url, { ...options, redirect: "error" }).catch(() => {
    options.signal?.throwIfAborted();
    throw Error("供应商连接失败，请检查网络");
  });
  if (!res.ok) {
    await res.body?.cancel();
    const problem = {
      400: "请求参数或模型无效",
      401: "密钥无效",
      402: "余额不足",
      403: "拒绝访问",
      404: "模型或接口不存在",
      429: "频率或额度受限",
    };
    throw Error(
      "HTTP " + res.status + " " + (problem[res.status] || "供应商请求失败"),
    );
  }
  return res;
}

async function* events(body) {
  let buf = "",
    data = [];
  for await (const chunk of body.pipeThrough(new TextDecoderStream())) {
    buf += chunk;
    let pos;
    while ((pos = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, pos).trimEnd();
      buf = buf.slice(pos + 1);
      if (line.startsWith("data:")) data.push(line.slice(5).trimStart());
      if (!line && data.length) {
        const raw = data.join("\n");
        data = [];
        if (raw === "[DONE]") return;
        try {
          yield JSON.parse(raw);
        } catch {
          throw Error("流式响应格式错误");
        }
      }
    }
  }
}

async function generate({ account, prompt, images = [], onDelta, signal, onStatus }) {
  const { google, model, headers } = api(account);
  const url = google
    ? GEM + "/models/" + model + ":streamGenerateContent?alt=sse"
    : DS + "/chat/completions";
  const effort = account.effort || undefined;
  const thinkingConfig =
    effort && /^gemini-3/.test(model)
      ? { thinkingLevel: effort.toUpperCase() }
      : undefined;
  if (google && effort && !thinkingConfig)
    throw Error("该模型请将推理强度留空");
  const validImgs = (images || []).filter((img) => img?.base64 && img?.mime);
  const body = google
    ? {
        contents: [
          {
            role: "user",
            parts: [
              { text: prompt },
              ...validImgs.map((img) => ({
                inlineData: { mimeType: img.mime, data: img.base64 },
              })),
            ],
          },
        ],
        generationConfig: { thinkingConfig, maxOutputTokens: 8192 },
      }
    : {
        model,
        stream: true,
        stream_options: { include_usage: true },
        messages: [
          {
            role: "user",
            content: validImgs.length
              ? [
                  { type: "text", text: prompt },
                  ...validImgs.map((img) => ({
                    type: "image_url",
                    image_url: { url: img.dataUrl },
                  })),
                ]
              : prompt,
          },
        ],
        reasoning_effort: effort,
        max_tokens: 8192,
      };
  const res = await request(url, {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  let text = "",
    finish,
    usage = missing();
  onStatus?.("正在生成");
  for await (const item of events(res.body)) {
    signal.throwIfAborted();
    if (item.error) throw Error("供应商流式调用失败");
    const msg = google ? item.candidates?.[0] : item.choices?.[0];
    const delta = google
      ? msg?.content?.parts
          ?.filter((p) => !p.thought)
          .map((p) => p.text)
          .join("")
      : msg?.delta?.content;
    if (delta) {
      text += delta;
      onDelta?.(delta);
    }
    finish = msg?.finishReason ?? msg?.finish_reason ?? finish;
    const u = item.usageMetadata ?? item.usage;
    if (u)
      usage = google
        ? {
            input: u.promptTokenCount ?? null,
            cached: u.cachedContentTokenCount ?? null,
            write: null,
            output:
              u.totalTokenCount != null && u.promptTokenCount != null
                ? u.totalTokenCount - u.promptTokenCount
                : null,
          }
        : {
            input: u.prompt_tokens ?? null,
            output: u.completion_tokens ?? null,
            cached:
              u.prompt_cache_hit_tokens ??
              u.prompt_tokens_details?.cached_tokens ??
              null,
            write: null,
          };
  }
  if (!text || finish !== (google ? "STOP" : "stop"))
    throw Object.assign(Error("输出不完整、受限或已截断"), { usage });
  return { text, usage };
}

let cachedCodexExe = "";
async function executable(env) {
  if (cachedCodexExe) {
    try {
      await access(cachedCodexExe);
      return cachedCodexExe;
    } catch {
      cachedCodexExe = "";
    }
  }
  const system = path.join(env.SystemRoot, "System32");
  try {
    const { stdout } = await promisify(execFile)(
      path.join(system, "WindowsPowerShell", "v1.0", "powershell.exe"),
      [
        "-NoProfile",
        "-NonInteractive",
        "-Command",
        "(Get-AppxPackage -Name OpenAI.Codex | Select-Object -First 1).InstallLocation",
      ],
      { env, windowsHide: true, timeout: 8000 },
    );
    if (path.isAbsolute(stdout.trim())) {
      const file = path.join(stdout.trim(), "app", "resources", "codex.exe");
      await access(file);
      cachedCodexExe = file;
      return file;
    }
  } catch {}
  for (const dir of env.PATH.split(";").filter((d) => path.isAbsolute(d))) {
    const file = path.join(dir, "codex.exe");
    try {
      await access(file);
      cachedCodexExe = file;
      return file;
    } catch {}
  }
  throw Error("找不到 Codex，请安装官方 Windows 版");
}

const clipStep = (s, n = 180) => {
  const t = String(s || "").replace(/\s+/g, " ").trim();
  return t.length > n ? t.slice(0, n - 1) + "…" : t;
};
export function parseCodexEvent(method, p) {
  if (!p || typeof p !== "object") return null;
  if (method === "item/started" || method === "item/completed") {
    const item = p.item;
    if (!item || item.type === "agentMessage" || item.type === "userMessage")
      return null;
    const done = method === "item/completed";
    const rawState = String(item.status || "").toLowerCase();
    const state =
      /fail|err|cancel|declin/.test(rawState) ||
      (done && typeof item.exitCode === "number" && item.exitCode !== 0) ||
      item.success === false
        ? "failed"
        : done
          ? "done"
          : "running";
    const id = String(item.id || item.type);
    if (item.type === "commandExecution") {
      const code =
        done && typeof item.exitCode === "number"
          ? "（退出码 " + item.exitCode + "）"
          : "";
      return {
        id,
        kind: "command",
        title: "执行命令" + code,
        detail: clipStep(item.command || item.cwd || ""),
        state,
      };
    }
    if (item.type === "fileChange") {
      const names = Array.isArray(item.changes)
        ? item.changes
            .map((c) => c?.path || c?.file || c?.newPath || "")
            .filter(Boolean)
            .slice(0, 4)
            .join("，")
        : "";
      return {
        id,
        kind: "file",
        title: "修改文件",
        detail: clipStep(names || "工作区变更"),
        state,
      };
    }
    if (item.type === "reasoning") {
      const text = Array.isArray(item.summary)
        ? item.summary.map((s) => (typeof s === "string" ? s : s?.text)).join(" ")
        : item.summary || "";
      return {
        id,
        kind: "thinking",
        title: "深度思考",
        detail: clipStep(text),
        state,
      };
    }
    if (item.type === "plan")
      return {
        id,
        kind: "plan",
        title: "制定计划",
        detail: clipStep(item.text || ""),
        state,
      };
    if (item.type === "mcpToolCall" || item.type === "dynamicToolCall")
      return {
        id,
        kind: "tool",
        title:
          (item.type === "mcpToolCall" ? "MCP · " : "工具 · ") +
          clipStep(item.tool || "调用", 40),
        detail: clipStep(item.server || ""),
        state,
      };
    if (item.type === "webSearch")
      return {
        id,
        kind: "search",
        title: "网页搜索",
        detail: clipStep(item.query || ""),
        state,
      };
    if (item.type === "imageView")
      return {
        id,
        kind: "file",
        title: "查看图片",
        detail: clipStep(item.path || ""),
        state,
      };
    if (item.type === "contextCompaction")
      return {
        id,
        kind: "status",
        title: "压缩上下文",
        detail: "",
        state,
      };
    return {
      id,
      kind: "tool",
      title: "步骤 · " + clipStep(item.type, 32),
      detail: "",
      state,
    };
  }
  if (
    method === "item/commandExecution/outputDelta" ||
    method === "item/fileChange/outputDelta" ||
    method === "item/reasoning/summaryTextDelta" ||
    method === "item/plan/delta"
  ) {
    const id = String(p.itemId || method);
    const kind = method.includes("command")
      ? "command"
      : method.includes("fileChange")
        ? "file"
        : method.includes("plan")
          ? "plan"
          : "thinking";
    const title =
      kind === "command"
        ? "执行命令"
        : kind === "file"
          ? "修改文件"
          : kind === "plan"
            ? "制定计划"
            : "深度思考";
    return {
      id,
      kind,
      title,
      delta: String(p.delta || ""),
      state: "running",
    };
  }
  return null;
}

async function launch(home, signal, workdir = "") {
  if (!/^[A-Z]:\\/i.test(home))
    throw Error("Codex 账号目录必须使用本地路径");
  await mkdir(home, { recursive: true });
  if ((await realpath(home)).toLowerCase() !== path.resolve(home).toLowerCase())
    throw Error("拒绝重定向的账号目录");
  const tmp = path.join(home, "temp"),
    empty = path.join(home, "empty");
  for (const dir of [tmp, empty]) await mkdir(dir, { recursive: true });
  let cwd = empty;
  if (workdir) {
    if (!/^[A-Z]:\\/i.test(workdir)) throw Error("工作目录必须使用本地路径");
    const resolved = path.resolve(workdir);
    if ((await realpath(resolved)).toLowerCase() !== resolved.toLowerCase())
      throw Error("工作目录不可为链接");
    cwd = resolved;
  }
  const env = {
    SystemRoot: process.env.SystemRoot,
    PATH: process.env.PATH,
    USERPROFILE: home,
    HOME: home,
    TEMP: tmp,
    TMP: tmp,
    APPDATA: home,
    LOCALAPPDATA: home,
    CODEX_HOME: home,
    CODEX_SQLITE_HOME: home,
  };
  const file = await executable(env);
  signal.throwIfAborted();
  const child = spawn(
    file,
    ["app-server", "--stdio", "-c", 'cli_auth_credentials_store="file"'],
    { env, cwd, windowsHide: true, stdio: ["pipe", "pipe", "pipe"] },
  );
  const stderrTail = createStderrTail(child.stderr, 4096);
  child.stdin.on("error", () => {});
  child.on("error", () => child.stdout.destroy());
  return { child, stderrTail, cwd };
}

// Each run owns its app-server process and optionally resumes a persistent threadId.
async function codex(
  {
    home,
    signal,
    account,
    onStatus,
    prompt,
    fullPrompt,
    images = [],
    resumeSessionId = "",
    onDelta,
    onStep,
    fullAccess = false,
    accessMode = "",
    workspace = "",
  },
  operation,
) {
  const mode = accessMode || (fullAccess ? "full" : "none");
  const workdir =
    operation === "run" && (mode === "full" || mode === "read") && workspace
      ? workspace
      : "";
  const tempImgs = [];
  const { child, stderrTail, cwd } = await launch(home, signal, workdir);
  const lines = createInterface({ input: child.stdout, crlfDelay: Infinity });
  const stream = lines[Symbol.asyncIterator]();
  const coalescer = createDeltaCoalescer(onDelta, { maxChars: 8192, flushMs: 35 });
  let seq = 0,
    threadId,
    turnId,
    text = "",
    usage = missing();
  const send = (v) => {
    try {
      if (child.stdin.writable) child.stdin.write(JSON.stringify(v) + "\n");
    } catch {}
  };
  function cancel() {
    coalescer.cancel();
    if (turnId)
      send({
        id: ++seq,
        method: "turn/interrupt",
        params: { threadId, turnId },
      });
    try {
      child.stdin.end();
    } catch {}
    setTimeout(() => {
      if (child.exitCode === null) killProcessTree(child);
    }, 250).unref();
  }
  signal.addEventListener("abort", cancel, { once: true });
  async function next() {
    while (true) {
      signal.throwIfAborted();
      const { value, done } = await stream.next();
      signal.throwIfAborted();
      if (done) {
        const detail = stderrTail.summary(180);
        throw Error("Codex 服务已断开" + (detail ? " · " + detail : ""));
      }
      let msg;
      try {
        msg = JSON.parse(value);
      } catch {
        throw Error("Codex 协议错误");
      }
      if (msg.method && msg.id != null) {
        if (/approval|permission/i.test(String(msg.method)) && mode !== "full") {
          send({ id: msg.id, result: { decision: "decline" } });
          continue;
        }
        throw Error("拒绝 Codex 额外权限请求");
      }
      return msg;
    }
  }
  async function rpc(method, params) {
    const id = ++seq;
    send({ method, id, params });
    while (true) {
      const m = await next();
      if (m.id !== id) continue;
      if (m.error)
        throw Error("Codex " + method + " 失败 (" + m.error.code + ")");
      return m.result;
    }
  }
  try {
    await rpc("initialize", {
      clientInfo: { name: "parliament", version: "0.1.0" },
      capabilities: { experimentalApi: true },
    });
    send({ method: "initialized" });
    if (operation === "login") {
      const auth = await rpc("account/login/start", { type: "chatgpt" });
      if (!auth.authUrl?.startsWith("https://auth.openai.com/"))
        throw Error("登录地址异常");
      onStatus?.(auth.authUrl);
      while (true) {
        const m = await next();
        if (
          m.method !== "account/login/completed" ||
          m.params.loginId !== auth.loginId
        )
          continue;
        if (!m.params.success) throw Error("登录失败，请重新授权");
        break;
      }
    }
    const identity = await rpc("account/read", { refreshToken: false });
    if (identity.account?.type !== "chatgpt")
      throw Error("此独立目录尚未登录 ChatGPT");
    if (operation === "models") {
      const rows = [];
      let cursor = null;
      do {
        const page = await rpc("model/list", {
          limit: 100,
          cursor,
          includeHidden: false,
        });
        for (const m of page.data)
          if (!m.hidden)
            rows.push({ id: m.model || m.id, name: m.displayName });
        cursor = page.nextCursor;
      } while (cursor && rows.length < 1000);
      return rows;
    }
    if (operation !== "run") {
      const stableId = identity.userId || identity.account.email;
      const fingerprint = stableId
        ? createHash("sha256").update(stableId).digest("hex").slice(0, 10)
        : "用户标识未知";
      const label =
        (identity.account.planType || "ChatGPT") + " · " + fingerprint;
      let limits = null;
      try {
        const { rateLimits } = await rpc("account/rateLimits/read", {});
        limits = [rateLimits.primary, rateLimits.secondary].filter(Boolean);
      } catch {
        signal.throwIfAborted();
      }
      return {
        ok: true,
        detail: label + (limits ? "" : " · 额度未知"),
        limits,
      };
    }
    const threadParams =
      mode === "full" && workdir
        ? {
            ephemeral: false,
            cwd: workdir,
            baseInstructions:
              "You are an assigned Parliament member granted full local workspace access in " +
              workdir +
              ". You may read/write files and run commands directly to finish the task, but never access ParliamentData or credential files. Report real changes and verification clearly.",
            sandbox: "danger-full-access",
            approvalPolicy: "never",
            model: account.model || null,
          }
        : mode === "read" && workdir
          ? {
              ephemeral: false,
              cwd: workdir,
              baseInstructions:
                "You are an assigned Parliament advisor granted READ-ONLY access to the project workspace in " +
                workdir +
                ". Inspect files, search code, and cite exact real file paths and line numbers to refine plans. Never modify files, run destructive commands, or access ParliamentData/credentials.",
              sandbox: "read-only",
              approvalPolicy: "never",
              model: account.model || null,
            }
          : {
              ephemeral: false,
              cwd,
              isolatedDynamicTools: true,
              dynamicTools: [],
              baseInstructions:
                "Respond only in text as the assigned Parliament member. You have no local tools.",
              developerInstructions: "No command execution.",
              sandbox: "read-only",
              approvalPolicy: "never",
              environments: [],
              model: account.model || null,
            };
    let resumed = false;
    if (resumeSessionId) {
      try {
        const res = await rpc("thread/resume", {
          threadId: resumeSessionId,
          cwd: threadParams.cwd,
          sandbox: threadParams.sandbox,
          approvalPolicy: "never",
          model: account.model || null,
        });
        threadId = res?.thread?.id || resumeSessionId;
        resumed = true;
      } catch {
        resumed = false;
      }
    }
    if (!resumed) {
      const start = await rpc("thread/start", threadParams);
      threadId = start.thread.id;
    }
    const turnInput = resumed ? prompt : fullPrompt || prompt;

    const inputItems = [{ type: "text", text: turnInput, text_elements: [] }];
    for (let idx = 0; idx < (images || []).length; idx++) {
      const img = images[idx];
      if (!img?.base64) continue;
      const ext = img.mime?.includes("png") ? ".png" : img.mime?.includes("webp") ? ".webp" : ".jpg";
      const file = path.join(home, "temp", `turn-img-${crypto.randomUUID()}-${idx}${ext}`);
      await writeFile(file, Buffer.from(img.base64, "base64"));
      tempImgs.push(file);
      inputItems.push({ type: "localImage", path: file });
    }
    const turn = await rpc("turn/start", {
      threadId,
      input: inputItems,
      effort: account.effort || null,
    });
    turnId = turn.turn.id;
    onStatus?.(
      mode === "full" && workdir
        ? "正在执行本地任务"
        : mode === "read" && workdir
          ? "正在只读查证项目"
          : "正在生成",
    );
    while (true) {
      const { method, params: p } = await next();
      if (p?.threadId !== threadId || (p.turnId && p.turnId !== turnId))
        continue;
      const step = parseCodexEvent(method, p);
      if (step) {
        onStep?.(step);
        if (step.state === "running" && step.title) onStatus?.(step.title);
      }
      if (method === "item/agentMessage/delta") {
        text += p.delta;
        coalescer.push(p.delta);
      }
      if (
        method === "item/completed" &&
        p.item.type === "agentMessage" &&
        !text
      ) {
        text = p.item.text;
        coalescer.push(text);
      }
      if (method === "thread/tokenUsage/updated") {
        const u = p.tokenUsage.total;
        usage = {
          input: u.inputTokens ?? null,
          output: u.outputTokens ?? null,
          cached: u.cachedInputTokens ?? null,
          write: u.cacheWriteInputTokens ?? null,
        };
      }
      if (method === "turn/completed" && p.turn.id === turnId) {
        coalescer.flush();
        if (p.turn.status !== "completed" || !text) {
          const code = p.turn.error?.codexErrorInfo;
          const detail =
            p.turn.error?.message || stderrTail.summary(180) || "";
          throw Object.assign(
            Error(
              code === "usageLimitExceeded"
                ? "额度不足"
                : "Codex 执行失败" +
                    (detail ? " · " + detail : "，请检查网络、模型与登录状态"),
            ),
            { usage },
          );
        }
        return { text, usage, sessionId: threadId, resumed };
      }
    }
  } finally {
    coalescer.flush();
    signal.removeEventListener("abort", cancel);
    lines.close();
    for (const f of tempImgs)
      await rm(f, { force: true }).catch(() => {});
    if (!signal.aborted) {
      try {
        child.stdin.end();
      } catch {}
      setTimeout(() => {
        if (child.exitCode === null) killProcessTree(child);
      }, 1000).unref();
    }
  }
}
function timed(opts, ms) {
  const timeout = AbortSignal.timeout(ms);
  return {
    ...opts,
    signal: opts.signal ? AbortSignal.any([opts.signal, timeout]) : timeout,
  };
}
export async function run(opts) {
  if(opts.account.provider==="geminiWeb") return webRequest(timed(opts,420000),"run");
  if (opts.account.provider === "custom") return customRun(opts);
  const args = timed(opts, 1800000);
  if (args.account.provider === "antigravity") return agy(args, "run");
  return args.account.provider === "codex"
    ? withCam(args, (v) => codex(v, "run"))
    : generate(args);
}
export async function check(opts) {
  if(opts.account.provider==="geminiWeb") {
    try { return await webRequest(timed(opts,95000),"check"); }
    catch(e){ if(opts.signal?.aborted) throw e; return {ok:false,detail:e.message.slice(0,200)}; }
  }
  if (opts.account.provider === "custom") return customCheck(opts);
  const args = timed(opts, 30000);
  try {
    if (args.account.provider === "antigravity")
      return await agy(args, "check");
    if (args.account.provider === "codex")
      return await withCam(args, (v) => codex(v, "check"));
    const { google, headers, model } = api(args.account);
    const res = await request(
      google ? GEM + "/models/" + model : DS + "/models",
      { headers, signal: args.signal },
    );
    const obj = await res.json().catch(() => {
      throw Error("模型列表格式无效");
    });
    if (
      google
        ? !obj.supportedGenerationMethods?.includes("generateContent")
        : !obj.data?.some((m) => m.id === model)
    )
      throw Error("模型不可用，请检查模型名称");
    return { ok: true, detail: model + " 可访问，未调用生成", limits: null };
  } catch (e) {
    args.signal.throwIfAborted();
    return { ok: false, detail: e.message, limits: null };
  }
}
let loggingIn = false;
export async function login(opts) {
  if(opts.account.provider==="geminiWeb") return webRequest(timed(opts,95000),"login");
  if (opts.account.provider === "antigravity")
    return agy(timed(opts, 300000), "login");
  if (opts.account.cam) throw Error("绑定账号请在原客户端登录");
  if (opts.account.provider !== "codex") throw Error("此供应商请使用 API Key");
  if (loggingIn) throw Error("请先完成或取消另一个 Codex 登录");
  loggingIn = true;
  try {
    return await codex(timed(opts, 300000), "login");
  } finally {
    loggingIn = false;
  }
}

export async function listModels(opts) {
  if(opts.account.provider==="geminiWeb") return webRequest(timed(opts,95000),"models");
  if (opts.account.provider === "custom") return customModels(opts);
  const args = timed(opts, 30000);
  const { account, signal } = args;
  if (account.provider === "antigravity") return agy(args, "models");
  if (account.provider === "codex")
    return withCam(args, (v) => codex(v, "models"));
  const { headers, google } = api({ ...account, model: "" });
  const rows = [];
  let token;
  do {
    const url = new URL((google ? GEM : DS) + "/models");
    if (token) url.searchParams.set("pageToken", token);
    const page = await (await request(url, { headers, signal })).json();
    if (!google) return page.data.map((m) => ({ id: m.id }));
    for (const m of page.models)
      if (m.supportedGenerationMethods?.includes("generateContent"))
        rows.push({ id: m.name.replace(/^models\//, ""), name: m.displayName });
    token = page.nextPageToken;
  } while (token && rows.length < 1000);
  return rows;
}
