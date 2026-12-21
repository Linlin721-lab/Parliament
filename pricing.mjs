// Official reference API pricing (CNY / 1M tokens) & model vision capability helpers.
export const USD_TO_CNY = 7.25;

// Built-in fallback reference table (CNY per 1M tokens: input, output, cache read).
export const BUILTIN_PRICING = {
  // DeepSeek official (CNY)
  "deepseek-chat": { input: 2, output: 8, cache: 0.5, source: "DeepSeek 内置估价" },
  "deepseek-reasoner": { input: 4, output: 16, cache: 1, source: "DeepSeek 内置估价" },
  "deepseek-flash": { input: 1, output: 4, cache: 0.25, source: "DeepSeek 内置估价" },
  "deepseek-v3": { input: 2, output: 8, cache: 0.5, source: "DeepSeek 内置估价" },
  "deepseek-r1": { input: 4, output: 16, cache: 1, source: "DeepSeek 内置估价" },
  // Google Gemini official (USD -> CNY)
  "gemini-2.5-pro": { input: 9.06, output: 72.5, cache: 2.27, source: "Google Gemini 内置估价" },
  "gemini-2.5-flash": { input: 2.18, output: 18.13, cache: 0.54, source: "Google Gemini 内置估价" },
  "gemini-2.5-flash-lite": { input: 0.73, output: 2.9, cache: 0.18, source: "Google Gemini 内置估价" },
  "gemini-3-pro": { input: 14.5, output: 87, cache: 3.63, source: "Google Gemini 内置估价" },
  "gemini-3-flash": { input: 3.63, output: 21.75, cache: 0.91, source: "Google Gemini 内置估价" },
  "gemini-3.5-flash-lite": { input: 0.73, output: 2.9, cache: 0.18, source: "Google Gemini 内置估价" },
  // OpenAI / Codex official (USD -> CNY)
  "gpt-5": { input: 9.06, output: 72.5, cache: 0.91, source: "OpenAI 内置估价" },
  "gpt-5.1": { input: 9.06, output: 72.5, cache: 0.91, source: "OpenAI 内置估价" },
  "gpt-5.2": { input: 12.69, output: 101.5, cache: 1.27, source: "OpenAI 内置估价" },
  "gpt-5-mini": { input: 1.81, output: 14.5, cache: 0.18, source: "OpenAI 内置估价" },
  "gpt-4.1": { input: 14.5, output: 58, cache: 3.63, source: "OpenAI 内置估价" },
  "gpt-4.1-mini": { input: 2.9, output: 11.6, cache: 0.73, source: "OpenAI 内置估价" },
  "gpt-4o": { input: 18.13, output: 72.5, cache: 9.06, source: "OpenAI 内置估价" },
  "gpt-4o-mini": { input: 1.09, output: 4.35, cache: 0.54, source: "OpenAI 内置估价" },
  "o3": { input: 14.5, output: 58, cache: 3.63, source: "OpenAI 内置估价" },
  "o4-mini": { input: 7.98, output: 31.9, cache: 1.99, source: "OpenAI 内置估价" },
  // Kimi / MiniMax / Qwen
  "kimi-k2": { input: 4, output: 16, cache: 1, source: "Moonshot 内置估价" },
  "moonshot-v1-8k": { input: 2, output: 10, cache: 2, source: "Moonshot 内置估价" },
  "moonshot-v1-32k": { input: 5, output: 20, cache: 5, source: "Moonshot 内置估价" },
  "minimax-m1": { input: 2, output: 8, cache: 0.5, source: "MiniMax 内置估价" },
  "minimax-m2": { input: 2.1, output: 8.4, cache: 0.5, source: "MiniMax 内置估价" },
  "qwen-max": { input: 2.4, output: 9.6, cache: 0.6, source: "通义千问内置估价" },
  "qwen-plus": { input: 0.8, output: 2, cache: 0.2, source: "通义千问内置估价" },
  "qwen-turbo": { input: 0.3, output: 0.6, cache: 0.1, source: "通义千问内置估价" },
};

const roundPrice = (n) =>
  Number.isFinite(n) && n > 0 ? Number(n.toFixed(4)) : null;

export function normalizeModelKey(model = "") {
  return String(model || "")
    .trim()
    .toLowerCase()
    .replace(/^(models|openai|google|deepseek|anthropic|moonshot|minimax|qwen)\//, "")
    .replace(/-(none|minimal|low|medium|high|xhigh|max)$/, "");
}

export function lookupModelPricing(model, provider = "", remoteTable = null) {
  const key = normalizeModelKey(model);
  if (!key) return null;
  const sources = [remoteTable, BUILTIN_PRICING].filter(Boolean);
  for (const tbl of sources) {
    if (Object.hasOwn(tbl,key)) return { ...tbl[key] };
    // Prefix match longest key first
    const hit = Object.keys(tbl)
      .filter((k) => key.startsWith(k + "-") && /^\d{4}-\d{2}-\d{2}$/.test(key.slice(k.length+1)))
      .sort((a, b) => b.length - a.length)[0];
    if (hit) return { ...tbl[hit] };
  }


  return null;
}

export function estimateCallCost(usage, prices) {
  if (!usage || !prices) return null;
  if (!Number.isFinite(usage.input) || !Number.isFinite(usage.output)) return null;
  if (!(prices.input > 0) || !(prices.output > 0)) return null;
  const cacheRate = prices.cache > 0 ? prices.cache : prices.input;
  const cost =
    (usage.input * prices.input +
      usage.output * prices.output +
      (usage.cached || 0) * (cacheRate - prices.input)) /
    1e6;
  return Number.isFinite(cost) && cost >= 0 ? cost : null;
}

export function supportsVision(account, modelOverride = "") {
  if (!account) return false;
  if (account.vision === "yes") return true;
  if (account.vision === "no") return false;
  const m = normalizeModelKey(modelOverride || account.model || "");
  if (["google", "codex", "antigravity","geminiWeb"].includes(account.provider)) return true;
  if (account.provider === "deepseek") return m === "deepseek-flash" || /\b(vl|vision)\b/.test(m);
  if (!m) return account.protocol === "gemini";
  return /gemini|gpt-4o|gpt-4\.1|gpt-5|codex|\bo[134]\b|o3-|o4-|claude-(?:3|4|opus|sonnet|haiku)|qwen.*vl|glm-4v|pixtral|llava|vision|omni|kimi-k2\.5|minimax-vl/i.test(
    m,
  );
}

export function parseDeepSeek(html) {
  const table = html.match(/<table\b[^]*?<\/table>/i)?.[0]?.replace(/<[^>]*>/g," ") || "";
  const models = table.split("BASE URL")[0].match(/deepseek-[a-z0-9.-]+/gi) || [];
  const rows = [...table.matchAll(/高峰时段((?:\s*[0-9.]+元)+)/g)].map(m=>m[1].match(/[0-9.]+/g).map(Number));
  if(!models.length || rows.length!==3 || !/缓存命中[^]*缓存未命中[^]*百万tokens输出/i.test(table) || rows.some(r=>r.length!==models.length || r.some(v=>!(v>0)))) return {};
  return Object.fromEntries(models.map((id,i)=>[id,{input:rows[1][i],output:rows[2][i],cache:rows[0][i],source:"DeepSeek 官网高峰价"}]));
}

export async function fetchOfficialPricing(signal,previous) {
  const table = {};
  const timeout = AbortSignal.timeout(7000);
  const sig = signal ? AbortSignal.any([signal, timeout]) : timeout;
  const official = fetch("https://api-docs.deepseek.com/zh-cn/quick_start/pricing/",{signal:sig}).then(r=>r.ok?r.text():"").then(parseDeepSeek).catch(()=>({}));
  try {
    const res = await fetch("https://openrouter.ai/api/v1/models", {
      signal: sig,
      headers: { Accept: "application/json" },
    });
    if (res.ok) {
      const json = await res.json();
      for (const item of json?.data || []) {
        const id = normalizeModelKey(item?.id || "");
        const pIn = Number(item?.pricing?.prompt) * 1e6 * USD_TO_CNY;
        const pOut = Number(item?.pricing?.completion) * 1e6 * USD_TO_CNY;
        const pCache = Number(item?.pricing?.input_cache_read) * 1e6 * USD_TO_CNY;
        if (id && Number.isFinite(pIn) && pIn > 0 && Number.isFinite(pOut) && pOut > 0) {
          table[id] = {
            input: roundPrice(pIn),
            output: roundPrice(pOut),
            cache: roundPrice(pCache) || roundPrice(pIn),
            source: "OpenRouter 参考价",
          };
        }
      }
    }
  } catch {}
  const direct=await official;
  const sourceLabel=[Object.keys(direct).length && "DeepSeek 官网高峰价",Object.keys(table).length && "OpenRouter 参考价（美元按 ¥7.25）"].filter(Boolean).join(" + ") || "内置估价";
  Object.assign(table,direct);
  const combined={...BUILTIN_PRICING,...previous,...table};
  return {
    table: combined,
    count: Object.keys(combined).length,
    onlineCount: Object.keys(table).length,
    source: sourceLabel,
    updatedAt: Date.now(),
  };
}
