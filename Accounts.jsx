import { tuning, catalog } from "./tuning.mjs";
import { lookupModelPricing, supportsVision } from "./pricing.mjs";
import React, { useEffect, useState } from "react";
import {
  Plus,
  Pencil,
  Trash2,
  Clipboard,
  CheckCircle2,
  AlertCircle,
  ArrowLeft,
} from "lucide-react";

export function ModelField({
  account,
  value = "",
  onChange,
  placeholder,
  ...props
}) {
  const [manual, setManual] = useState(false);
  const selection = tuning(account, { model: value });
  if(account?.provider==="geminiWeb")return (
    <select {...props} value={value} onChange={onChange} style={{minWidth:0,maxWidth:"100%"}}>
      <option value="">{account.refreshing && !selection.items.length ? "正在获取模型…" : placeholder || "网页默认"}</option>
      {value && !selection.items.some(m=>m.id===value) && <option value={value} disabled>模型不可用，请重新选择</option>}
      {selection.items.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}
    </select>
  );
  const items = selection.items;
  if (!items.length)
    return (
      <input
        {...props}
        value={value}
        onChange={onChange}
        placeholder={placeholder}
      />
    );
  if (manual)
    return (
      <span className="row grow" style={{ minWidth: 0 }}>
        <input
          {...props}
          value={value}
          onChange={onChange}
          placeholder={placeholder}
        />
        <button type="button" onClick={() => setManual(false)}>
          列表
        </button>
      </span>
    );
  return (
    <select
      {...props}
      style={{ ...props.style, minWidth: 0, maxWidth: "100%" }}
      value={selection.id}
      onChange={(e) =>
        e.target.value === ":manual" ? setManual(true) : onChange(e)
      }
    >
      <option value="">{placeholder || "默认"}</option>
      {value && !items.some((m) => m.id === selection.id) && (
        <option value={value}>{value} · 当前设置</option>
      )}
      {items.map((m) => (
        <option key={m.id} value={m.id}>
          {m.name || m.id}
        </option>
      ))}
      <option value=":manual">手动输入模型 ID…</option>
    </select>
  );
}
export function Effort({ account, layer, parents = [], ...props }) {
  const current = tuning(account, layer, ...parents);
  const inherited = tuning(account, { model: layer.model }, ...parents);
  const value = current.levels.includes(layer.effort) ? layer.effort : "";
  return (
    <select {...props} disabled={!current.levels.length} value={value}>
      <option value="">
        {!current.levels.length
          ? "自动"
          : inherited.effort
            ? "默认 · " + inherited.effort
            : "默认"}
      </option>
      {current.levels.map((x) => (
        <option key={x}>{x}</option>
      ))}
    </select>
  );
}
const providers = {
  codex: [
    "Codex",
    "由 Codex 选择",
    ["low", "medium", "high", "xhigh"],
    "使用独立 ChatGPT 登录。保存后点「登录」，分别在两个浏览器配置文件中授权 A、B。",
  ],
  antigravity: [
    "Antigravity · 订阅",
    "由 Antigravity 选择",
    ["low", "medium", "high", "xhigh"],
    "使用本机 CLI 当前账号，切换登录会影响所有绑定成员。已有登录点「检测」，否则点「登录」，在浏览器选择已有订阅的个人 Google 账号。请保持额外付费和自动充值关闭。无需 API Key。",
  ],
  geminiWeb: [
    "Gemini Web · 实验版", "网页默认", [],
    "保存后点「登录」，在独立 Edge 窗口登录 Gemini。关闭该窗口，再回议会点「检测」。同一会话的同一成员会续用网页对话，会将提示词和关联文本发送至 Gemini，可能保留在网页历史中。可上传图片及勾选的附件原件。启动时刷新网页可用模型，额度以网页为准。"
  ],
  google: [
    "Google Gemini",
    "gemini-3.5-flash-lite",
    ["minimal", "low", "medium", "high"],
    "需要 Gemini Developer API 文本生成模型（LLM）的 Key。请勿填写 TTS 语音模型。API 项目独立计费，无法直接使用 Google AI Pro 订阅。",
  ],
  custom: [
    "自定义 API",
    "手填模型 ID 或保存后选择",
    [],
    "选择兼容协议，填写服务地址。保存与刷新模型不会生成内容。",
  ],
  deepseek: [
    "DeepSeek",
    "deepseek-flash",
    ["none", "low", "high", "max"],
    "使用 DeepSeek 开放平台 API Key。检测仅读取可用模型，实际生成按平台价格计费。",
  ],
};
const protocols = {
  chat: ["OpenAI · Chat Completions", "bearer", "/chat/completions"],
  responses: ["OpenAI · Responses", "bearer", "/responses"],
  anthropic: ["Anthropic · Messages", "x-api-key", "/messages"],
  gemini: ["Gemini · GenerateContent", "x-goog-api-key", "/models/"],
};
const presets = [
  ["Kimi 中国", "https://api.moonshot.cn/v1"],
  ["MiniMax 中国", "https://api.minimax.cn/v1"],
  ["Ollama", "http://127.0.0.1:11434/v1"],
  ["LM Studio", "http://127.0.0.1:1234/v1"],
];
function CustomSettings({ draft, change, changed }) {
  const { baseUrl = "", protocol, authType, stream } = draft;
  const cleaned = baseUrl.trim().replace(/\/+$/, "");
  const path =
    protocol === "gemini"
      ? "/models/" +
        (draft.model || "{model}") +
        (stream ? ":streamGenerateContent?alt=sse" : ":generateContent")
      : protocols[protocol][2];
  return (
    <div
      style={{
        ...grid,
        padding: 14,
        border: "1px solid var(--line)",
        borderRadius: 10,
      }}
    >
      <div className="row" style={{ flexWrap: "wrap" }}>
        <small className="muted">快速填入</small>
        {presets.map(([name, url]) => (
          <button
            key={name}
            type="button"
            style={{
              fontSize: 12,
              background: baseUrl === url ? "var(--tint)" : "var(--soft)",
            }}
            onClick={() =>
              change({
                name: draft.name || name,
                baseUrl: url,
                protocol: "chat",
                authType: url.startsWith("https:") ? "bearer" : "none",
              })
            }
          >
            {name}
          </button>
        ))}
      </div>
      <div style={{ ...grid, gridTemplateColumns: "3fr 2fr" }}>
        <label>
          接口协议
          <select
            style={{ width: "100%" }}
            value={protocol}
            onChange={(e) =>
              change({
                protocol: e.target.value,
                authType: protocols[e.target.value][1],
              })
            }
          >
            {Object.entries(protocols).map(([id, [name]]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label>
          认证方式
          <select
            style={{ width: "100%" }}
            value={authType}
            onChange={(e) => change({ authType: e.target.value })}
          >
            <option value="bearer">Bearer Token</option>
            <option value="x-api-key">x-api-key</option>
            <option value="x-goog-api-key">x-goog-api-key</option>
            <option value="none">无认证</option>
          </select>
        </label>
      </div>
      <label>
        Base URL
        <input
          style={{ width: "100%" }}
          required
          type="url"
          autoComplete="off"
          value={baseUrl}
          onChange={(e) => change({ baseUrl: e.target.value })}
          placeholder={
            protocol === "gemini"
              ? "https://generativelanguage.googleapis.com/v1beta"
              : "https://api.example.com/v1"
          }
        />
      </label>
      <small className="muted" style={{ overflowWrap: "anywhere" }}>
        {cleaned && !/[?#@]/.test(cleaned)
          ? "请求地址 · " + cleaned + path
          : "包含版本和路径前缀，不含密钥或具体接口路径。HTTP 仅限本机。"}
      </small>
      <div className="row">
        <label>
          <input
            type="checkbox"
            checked={stream}
            onChange={(e) => change({ stream: e.target.checked })}
          />{" "}
          流式输出
        </label>
        <small className="muted">
          {stream ? "逐段显示回复" : "等待完整回复"}
        </small>
      </div>
      {changed && authType !== "none" && (
        <small style={{ color: "var(--red)" }}>
          连接配置已变更，请重新填写密钥。
        </small>
      )}
    </div>
  );
}
const grid = { display: "grid", gap: 12 };
const date = (x) =>
  new Date(x).toLocaleString("zh-CN", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
function Quotas({ windows }) {
  if (!windows?.length) return <span className="muted">额度未知</span>;
  return (
    <div style={{ ...grid, gap: 4 }}>
      {windows.map(({ usedPercent, windowDurationMins: m, resetsAt }, i) => (
        <div className="row" key={i}>
          <span>
            {!m
              ? "周期未知"
              : m % 1440 === 0
                ? m / 1440 + " 天"
                : m % 60 === 0
                  ? m / 60 + " 小时"
                  : m + " 分钟"}
          </span>
          {usedPercent != null ? (
            <>
              <progress
                max={100}
                value={usedPercent}
                style={{ width: 96, accentColor: "var(--blue)" }}
              />
              已用 {usedPercent}%
            </>
          ) : (
            "额度未知"
          )}
          <span className="muted">
            {resetsAt ? date(resetsAt * 1000) + " 重置" : "重置时间未知"}
          </span>
        </div>
      ))}
    </div>
  );
}

export default function Accounts({ state, call, say }) {
  const [draft, set] = useState(null),
    [busy, setBusy] = useState(false),
    [syncing, setSyncing] = useState(false),
    [pricingTable, setPricingTable] = useState(null),
    [deleting, remove] = useState(null),
    [copied, copy] = useState("");
  const act = (action, id) => call(action, { id }).catch(() => {});
  useEffect(() => {
    call("pricingInfo")
      .then((res) => res?.table && setPricingTable(res.table))
      .catch(() => {});
    // Auto-refresh accounts that have no cached model list yet
    for (const a of state.accounts) {
      if (!a.modelsAt && !a.refreshing && !a.status) {
        call("refreshModels", { id: a.id }).catch(() => {});
      }
    }
  }, []);
  if (draft) {
    const { provider, id, hasKey } = draft,
      subscription = ["codex", "antigravity", "geminiWeb"].includes(provider);
    const [, model, , hint] = providers[provider];
    const custom = provider === "custom";
    const previous = state.accounts.find((a) => a.id === id);
    const changed =
      custom &&
      !!previous &&
      ["baseUrl", "protocol", "authType"].some((k) => previous[k] !== draft[k]);
    const needsKey = !subscription && (!custom || draft.authType !== "none");
    const retainKey = hasKey && !changed;
    function change(delta) {
      const reset = Object.keys(delta).some(
        (k) =>
          ["baseUrl", "protocol", "authType"].includes(k) &&
          draft[k] !== delta[k],
      );
      set({
        ...draft,
        ...delta,
        ...(reset ? { key: "", model: "", effort: "", models: [] } : {}),
      });
    }
    const bind = (k) => ({
      style: { width: "100%", minWidth: 0 },
      value: draft[k] ?? "",
      onChange: (e) => set({ ...draft, [k]: e.target.value }),
    });
    async function submit(e) {
      e.preventDefault();
      if (busy) return;
      setBusy(true);
      const payload = {
        id,
        provider,
        name: draft.name.trim(),
        model: draft.model?.trim() || "",
        effort: draft.effort || "",
        vision: draft.vision || "auto",
        key: needsKey ? draft.key?.trim() : "",
        ...(custom
          ? {
              baseUrl: draft.baseUrl.trim(),
              protocol: draft.protocol,
              authType: draft.authType,
              stream: draft.stream,
            }
          : {}),
      };
      for (const k of ["inputPrice", "outputPrice", "cachePrice"])
        payload[k] = Number(draft[k]) || null;
      try {
        await call("account", payload);
        set(null);
      } catch {
      } finally {
        setBusy(false);
      }
    }
    return (
      <form onSubmit={submit} style={grid}>
        <div className="row">
          <button type="button" onClick={() => set(null)}>
            <ArrowLeft size={16} /> 返回
          </button>
          <strong>{id ? "编辑账号" : "添加账号"}</strong>
        </div>
        <div style={{ ...grid, gridTemplateColumns: "1fr 1fr" }}>
          <label>
            供应商
            <select
              style={{ width: "100%" }}
              disabled={!!id}
              value={provider}
              onChange={(e) =>
                set({
                  name: draft.name,
                  provider: e.target.value,
                  ...(e.target.value === "custom"
                    ? {
                        baseUrl: "",
                        protocol: "chat",
                        authType: "bearer",
                        stream: true,
                      }
                    : {}),
                })
              }
            >
              {Object.entries(providers).map(([k, [label]]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            账号名称
            <input
              {...bind("name")}
              required
              maxLength={60}
              autoFocus
              placeholder="例如 架构组 A"
            />
          </label>
        </div>
        <div className="muted">
          {hint} {!id && provider!=="geminiWeb" && "保存后自动获取模型，稍后可编辑选择。"}
        </div>
        {custom && (
          <CustomSettings draft={draft} change={change} changed={changed} />
        )}
        {needsKey && (
          <label>
            API Key
            <input
              {...bind("key")}
              type="password"
              autoComplete="new-password"
              required={!retainKey}
              placeholder={retainKey ? "已保存，留空保留原 Key" : "粘贴密钥"}
            />
          </label>
        )}
        {provider==="geminiWeb" && previous && <label>默认模型<ModelField account={previous} {...bind("model")} placeholder="网页默认"/></label>}
        {provider!=="geminiWeb" && <>
        <div style={{ ...grid, gridTemplateColumns: "2fr 1fr 1fr" }}>
          <label>
            默认模型
            <ModelField
              account={custom ? draft : previous}
              {...bind("model")}
              placeholder={model}
              pattern={custom ? undefined : "[a-zA-Z0-9_.\\-]+"}
            />
          </label>
          <label>
            推理强度
            <Effort
              account={custom ? draft : previous || draft}
              layer={draft}
              {...bind("effort")}
            />
          </label>
          <label>
            视觉/多模态
            <select
              style={{ width: "100%" }}
              value={draft.vision || "auto"}
              onChange={(e) => set({ ...draft, vision: e.target.value })}
            >
              <option value="auto">
                自动（{supportsVision({ ...draft, vision: "auto" }, draft.model) ? "支持看图" : "纯文本"}）
              </option>
              <option value="yes">支持看图</option>
              <option value="no">仅纯文本</option>
            </select>
          </label>
        </div>
        {custom && (
          <small className="muted">
            生成前需手填模型 ID
            或从列表选择。推理强度默认不发送，仅在模型支持时指定。
          </small>
        )}
        <div className="row">
          <strong className="grow">
            {subscription ? "订阅等效价格" : "API 估算价格"} · 元 / 百万 Token
          </strong>
          <button
            type="button"
            onClick={() => {
              const hit = lookupModelPricing(
                draft.model || model,
                provider,
                pricingTable,
              );
              if (!hit) return say?.("未找到该模型的公开定价，可手动填写");
              set({
                ...draft,
                inputPrice: hit.input,
                outputPrice: hit.output,
                cachePrice: hit.cache || hit.input,
              });
              say?.(`已填入 ${hit.source}（输入 ¥${hit.input} / 输出 ¥${hit.output}）`);
            }}
          >
            填入参考价
          </button>
        </div>
        <div
          style={{ ...grid, gridTemplateColumns: "repeat(3,minmax(0,1fr))" }}
        >
          {["inputPrice", "outputPrice", "cachePrice"].map((k, i) => (
            <label key={k}>
              {["普通输入", "输出", "缓存读取"][i]}
              <input
                type="number"
                {...bind(k)}
                placeholder={i === 2 ? "按输入价" : "未知"}
                min="0.000001"
                step="any"
              />
            </label>
          ))}
        </div>
        <div className="muted">
          价格留空时无法计算成本，设有金额预算的群会停止调度。
          {id ? "保存将停止该账号成员正在执行的工作。" : ""}
        </div>
        </>}
        <button
          className="primary"
          disabled={
            busy ||
            !draft.name?.trim() ||
            (custom && !draft.baseUrl?.trim()) ||
            (needsKey && !retainKey && !draft.key?.trim())
          }
        >
          {busy ? "保存中…" : "保存账号"}
        </button>
      </form>
    );
  }
  return (
    <div style={grid}>
      <div className="row">
        <span className="grow muted">
          共 {state.accounts.length} 个账号 · 同账号的成员共享额度
        </span>
        <button
          disabled={syncing}
          onClick={async () => {
            setSyncing(true);
            try {
              await call("refreshAllModels");
              const res = await call("syncPricing", {
                applyAccounts: true,
                backfillCalls: true,
              });
              const info = await call("pricingInfo").catch(() => null);
              if (info?.table) setPricingTable(info.table);
              say?.(
                `已刷新模型并同步参考定价（匹配 ${res.updatedAccounts} 个账号）`,
              );
            } finally {
              setSyncing(false);
            }
          }}
        >
          {syncing ? "同步中…" : "拉取模型与参考定价"}
        </button>
        <button
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await call("importCam");
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? "检测中…" : "从 CAM 绑定双账号"}
        </button>
        <button
          className="primary"
          onClick={() => {
            remove(null);
            set({ provider: "codex" });
          }}
        >
          <Plus size={16} />
          添加账号
        </button>
      </div>
      {!state.accounts.length && (
        <p>
          先添加 Antigravity、Codex、Google Gemini、DeepSeek 或自定义 API
          账号，再将它分配给成员。两个 Plus 账号请分别添加，登录后核对用户指纹。
        </p>
      )}
      {state.accounts.map((a) => {
        const { id, status, check } = a,
          url = status?.startsWith("https://auth.openai.com/"),
          subscription = ["codex", "antigravity", "geminiWeb"].includes(a.provider);
        const count = state.members.filter(
          (m) => m.account === id && !m.deleted,
        ).length;
        return (
          <section
            key={id}
            style={{
              ...grid,
              gap: 8,
              borderTop: "1px solid var(--line)",
              paddingTop: 14,
            }}
          >
            <div className="row" style={{ flexWrap: "wrap" }}>
              <strong style={{ overflowWrap: "anywhere" }}>{a.name}</strong>
              <span className="muted grow">
                {providers[a.provider][0]} {a.cam ? "· CAM" : ""} · {count}{" "}
                位成员
              </span>
              {status ? (
                <button onClick={() => act("cancelLogin", id)}>取消</button>
              ) : (
                <>
                  {subscription && !a.cam && (
                    <button
                      className="primary"
                      onClick={() => {
                        copy("");
                        act("login", id);
                      }}
                    >
                      登录
                    </button>
                  )}
                  <button onClick={() => act("check", id)}>检测</button>
                  <button
                    title="编辑账号"
                    onClick={() => {
                      remove(null);
                      set(a);
                    }}
                  >
                    <Pencil size={15} />
                  </button>
                  <button title="删除账号" onClick={() => remove(id)}>
                    <Trash2 size={15} />
                  </button>
                </>
              )}
            </div>
            <div className="muted" style={{ overflowWrap: "anywhere" }}>
              {tuning(a, a).name || providers[a.provider][1]} ·{" "}
              {a.provider==="geminiWeb" ? "无独立强度选项" : tuning(a, a).effort || "默认强度"}
              {a.provider === "custom" && a.authType === "none"
                ? " · 无认证"
                : !subscription && (a.hasKey ? " · 已保存密钥" : " · 缺少密钥")}
            </div>
            {a.provider === "custom" && (
              <small className="muted" style={{ overflowWrap: "anywhere" }}>
                {protocols[a.protocol]?.[0]} · {a.baseUrl} ·{" "}
                {a.stream ? "流式" : "完整回复"}
              </small>
            )}
            {a.provider==="geminiWeb" && <small className="muted">独立 Edge · 多模态 · 登录后关闭网页窗口再点检测 · 删除条目会保留本地登录资料</small>}<div className="row">
              <small className="muted grow">
                {a.refreshing
                  ? "正在刷新模型…"
                  : a.modelsFailed
                    ? "刷新失败 · "
                    : ""}
                {a.modelsAt
                  ? catalog(a).length +
                    " 个模型 · " +
                    date(a.modelsAt) +
                    " 更新"
                  : !a.refreshing
                    ? a.provider==="geminiWeb" ? "登录检测后获取模型" : "暂无缓存，可手填模型 ID"
                    : ""}
              </small>
              <button
                disabled={!!status || a.refreshing}
                onClick={() => act("refreshModels", id)}
              >
                刷新模型
              </button>
            </div>
            {status ? (
              url ? (
                <div className="row">
                  <button
                    onClick={() =>
                      call("copy", { text: status })
                        .then(() => copy(id))
                        .catch(() => {})
                    }
                  >
                    <Clipboard size={15} />
                    {copied === id ? "已复制" : "复制登录链接"}
                  </button>
                  在浏览器打开并完成授权，等待自动返回
                </div>
              ) : (
                <div>{status}</div>
              )
            ) : (
              <>
                <div className="row" style={{ flexWrap: "wrap" }}>
                  {check?.ok ? (
                    <CheckCircle2 size={16} color="#12a477" />
                  ) : check ? (
                    <AlertCircle size={16} color="#dc6746" />
                  ) : null}
                  {check?.detail || "尚未检测"}
                  <span className="muted">{a.checked && date(a.checked)}</span>
                </div>
                {!["antigravity","geminiWeb"].includes(a.provider) && (
                  <Quotas windows={check?.limits} />
                )}
              </>
            )}
            {deleting === id && (
              <div className="row">
                <span className="grow">
                  {count
                    ? "请先解除成员绑定。"
                    : subscription
                      ? "删除条目？本地授权目录会保留。"
                      : "删除此账号条目和已保存的 Key？"}
                </span>
                <button onClick={() => remove(null)}>取消</button>
                {!count && (
                  <button
                    className="danger"
                    onClick={() => act("removeAccount", id)}
                  >
                    确认删除
                  </button>
                )}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
