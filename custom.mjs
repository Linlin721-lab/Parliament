// Custom protocols share transport, never credential state or provider defaults.
const auth = new Map([
  ["chat", "bearer"],
  ["responses", "bearer"],
  ["anthropic", "x-api-key"],
  ["gemini", "x-goog-api-key"],
]);
export function normalizeCustom(account) {
  const protocol = account.protocol ?? "chat";
  const authType = account.authType ?? auth.get(protocol);
  if (
    !auth.has(protocol) ||
    !["none", "bearer", "x-api-key", "x-goog-api-key"].includes(authType)
  )
    throw Error("未知协议或认证方式");
  let u;
  const raw = String(account.baseUrl ?? "").trim();
  try {
    u = new URL(raw);
  } catch {
    throw Error("请填写完整 API Base URL");
  }
  if (
    !/^https?:\/\//i.test(raw) ||
    u.username ||
    u.password ||
    /[?#\\\s]/.test(raw) ||
    /%(?:2f|5c|00)/i.test(raw)
  )
    throw Error("地址不能包含凭据、查询、片段或转义分隔符");
  if (
    u.protocol !== "https:" &&
    !(
      ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname) &&
      u.protocol === "http:"
    )
  )
    throw Error("请使用 HTTPS，仅本机环回允许 HTTP");
  const baseUrl = u.href.replace(/\/+$/, "");
  if (/\/(chat\/completions|responses|messages|models)$/.test(baseUrl))
    throw Error("仅填写接口根地址和版本前缀，请去除具体端点");
  return { baseUrl, protocol, authType, stream: account.stream !== false };
}
function setup({ account, signal }, ms) {
  const config = normalizeCustom(account);
  const headers = { "Content-Type": "application/json" };
  if (config.protocol === "anthropic")
    headers["anthropic-version"] = "2023-06-01";
  if (config.authType !== "none") {
    const key = account.key?.trim();
    if (!key || !/^[!-~]+$/.test(key)) throw Error("请填写有效的 API Key");
    if (config.authType === "bearer") headers.Authorization = "Bearer " + key;
    else headers[config.authType] = key;
  }
  const timeout = AbortSignal.timeout(ms);
  return {
    ...config,
    headers,
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  };
}
async function request(c, endpoint, payload) {
  const response = await fetch(c.baseUrl + "/" + endpoint, {
    redirect: "manual",
    signal: c.signal,
    headers: c.headers,
    method: payload ? "POST" : "GET",
    body: payload ? JSON.stringify(payload) : undefined,
  }).catch(() => {
    c.signal.throwIfAborted();
    throw Error("无法连接自定义服务，请检查地址与网络");
  });
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    const status = response.status;
    throw Error(
      "HTTP " +
        status +
        " " +
        (status >= 300 && status < 400
          ? "拒绝重定向"
          : {
              400: "参数错误",
              401: "认证失败",
              403: "无权访问",
              404: "接口或模型不存在",
              429: "额度不足或请求过快",
            }[status] || "请求失败"),
    );
  }
  return response;
}
function parse(s) {
  try {
    return JSON.parse(s);
  } catch {
    throw Error("自定义服务响应格式无效");
  }
}
async function* frames(response, c) {
  if (!response.body) throw Error("服务返回空响应");
  const sse = /text\/event-stream/i.test(
    response.headers.get("content-type") || "",
  );
  let buffer = "",
    lines = [],
    total = 0;
  try {
    for await (const chunk of response.body.pipeThrough(
      new TextDecoderStream(),
    )) {
      total += chunk.length;
      if (total > 16000000) throw Error();
      buffer += chunk;
      if (!sse) continue;
      let end;
      while ((end = buffer.indexOf("\n")) !== -1) {
        const line = buffer.slice(0, end).replace(/\r$/, "");
        buffer = buffer.slice(end + 1);
        if (line.startsWith("data:")) lines.push(line.slice(5).trimStart());
        if (!line && lines.length) {
          const raw = lines.join("\n");
          lines = [];
          if (raw.trim() === "[DONE]") return;
          yield parse(raw);
        }
      }
    }
    if (!sse) yield parse(buffer);
    else {
      if (buffer.startsWith("data:")) lines.push(buffer.slice(5).trimStart());
      if (lines.length && lines.join("\n").trim() !== "[DONE]")
        yield parse(lines.join("\n"));
    }
  } catch {
    c.signal.throwIfAborted();
    throw Error("响应中断、过大或格式无效");
  }
}
export async function customModels(opts) {
  const c = setup(opts, 30000);
  const rows = new Map();
  let suffix = "models";
  for (let page = 0; page < 10 && rows.size < 1000; page++) {
    const response = await request(c, suffix);
    let body;
    for await (const item of frames(response, c)) {
      body = item;
      break;
    }
    const models = body?.data ?? body?.models;
    if (!Array.isArray(models))
      throw Error("服务未提供可用的模型列表，可手填模型 ID");
    for (const m of models) {
      if (
        m?.supportedGenerationMethods &&
        !m.supportedGenerationMethods.includes("generateContent")
      )
        continue;
      const raw = typeof m === "string" ? m : (m?.id ?? m?.name);
      if (
        typeof raw !== "string" ||
        !raw ||
        raw.length > 512 ||
        raw.includes(opts.account.key?.trim() || "\0")
      )
        continue;
      const id = c.protocol === "gemini" ? raw.replace(/^models\//, "") : raw;
      rows.set(id, { id });
      if (rows.size >= 1000) break;
    }
    if (c.protocol === "gemini" && body.nextPageToken)
      suffix = "models?pageToken=" + encodeURIComponent(body.nextPageToken);
    else if (c.protocol === "anthropic" && body.has_more && body.last_id)
      suffix = "models?after_id=" + encodeURIComponent(body.last_id);
    else break;
  }
  return [...rows.values()];
}
export async function customCheck(opts) {
  try {
    const models = await customModels(opts);
    const model = opts.account.model?.trim();
    const found = model ? models.some((m) => m.id === model) : !!models.length;
    return {
      ok: found,
      detail: found
        ? "可访问模型列表（" + models.length + " 个），未调用生成"
        : "未列出所选模型，可手填 ID 单独试发",
      limits: null,
    };
  } catch (e) {
    opts.signal?.throwIfAborted();
    return {
      ok: false,
      detail: e.message + "。列表不受支持时可手填模型 ID",
      limits: null,
    };
  }
}
function build({ protocol, stream }, model, prompt, effort, images = []) {
  const validImgs = (images || []).filter((img) => img?.base64 && img?.mime);
  switch (protocol) {
    case "chat":
      return [
        "chat/completions",
        {
          model,
          stream,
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
          stream_options: stream ? { include_usage: true } : undefined,
        },
      ];
    case "responses":
      return [
        "responses",
        {
          model,
          stream,
          input: validImgs.length
            ? [
                {
                  role: "user",
                  content: [
                    { type: "input_text", text: prompt },
                    ...validImgs.map((img) => ({
                      type: "input_image",
                      image_url: img.dataUrl,
                    })),
                  ],
                },
              ]
            : prompt,
          reasoning: effort ? { effort } : undefined,
        },
      ];
    case "anthropic":
      return [
        "messages",
        {
          model,
          stream,
          messages: [
            {
              role: "user",
              content: validImgs.length
                ? [
                    { type: "text", text: prompt },
                    ...validImgs.map((img) => ({
                      type: "image",
                      source: {
                        type: "base64",
                        media_type: img.mime,
                        data: img.base64,
                      },
                    })),
                  ]
                : prompt,
            },
          ],
          max_tokens: 8192,
          output_config: effort ? { effort } : undefined,
        },
      ];
    case "gemini": {
      const id = model.replace(/^models\//, "");
      if (!/^[\w.-]+$/.test(id)) throw Error("Gemini 模型 ID 无效");
      return [
        "models/" +
          id +
          (stream ? ":streamGenerateContent?alt=sse" : ":generateContent"),
        {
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
          generationConfig: effort
            ? { thinkingConfig: { thinkingLevel: effort.toUpperCase() } }
            : undefined,
        },
      ];
    }
  }
}
function tokens(p, u) {
  let input = u.prompt_tokens ?? u.input_tokens ?? u.promptTokenCount ?? null;
  let output = u.completion_tokens ?? u.output_tokens ?? null;
  const cached =
    u.prompt_cache_hit_tokens ??
    u.prompt_tokens_details?.cached_tokens ??
    u.input_tokens_details?.cached_tokens ??
    u.cache_read_input_tokens ??
    u.cachedContentTokenCount ??
    null;
  const write = u.cache_creation_input_tokens ?? null;
  if (p === "anthropic" && input != null) input += (cached ?? 0) + (write ?? 0);
  if (p === "gemini")
    output =
      u.totalTokenCount != null && input != null
        ? u.totalTokenCount - input
        : (u.candidatesTokenCount ?? null);
  return Object.fromEntries(
    Object.entries({ input, output, cached, write }).map(([k, v]) => [
      k,
      Number.isSafeInteger(v) && v >= 0 ? v : null,
    ]),
  );
}
export async function customRun(opts) {
  const { account, prompt, images = [], onDelta, onStatus } = opts;
  const c = setup(opts, 1800000),
    p = c.protocol;
  const model = account.model?.trim();
  if (!model) throw Error("请先填写模型 ID");
  const response = await request(
    c,
    ...build(c, model, prompt, account.effort || undefined, images),
  );
  onStatus?.("正在生成");
  let text = "",
    finish,
    usage = {};
  for await (const chunk of frames(response, c)) {
    c.signal.throwIfAborted();
    if (!chunk || chunk.error || chunk.type === "error")
      throw Error("自定义服务返回错误");
    let delta = "";
    const result = chunk.response || chunk;
    Object.assign(
      usage,
      chunk.message?.usage,
      chunk.usageMetadata,
      result.usage,
    );
    if (p === "chat") {
      const first = chunk.choices?.[0];
      delta = first?.delta?.content ?? first?.message?.content;
      finish = first?.finish_reason ?? finish;
    } else if (p === "responses") {
      if (chunk.type === "response.output_text.delta") delta = chunk.delta;
      if (
        !text &&
        result.status === "completed" &&
        Array.isArray(result.output)
      )
        delta = result.output
          .flatMap((v) => (Array.isArray(v?.content) ? v.content : []))
          .filter((v) => v?.type === "output_text")
          .map((v) => v.text)
          .join("");
      finish = result.status ?? finish;
    } else if (p === "anthropic") {
      if (chunk.delta?.type === "text_delta") delta = chunk.delta.text;
      else if (chunk.content_block?.type === "text")
        delta = chunk.content_block.text;
      else if (Array.isArray(chunk.content))
        delta = chunk.content
          .filter((v) => v?.type === "text")
          .map((v) => v.text)
          .join("");
      finish = chunk.delta?.stop_reason ?? chunk.stop_reason ?? finish;
    } else {
      const candidate = chunk.candidates?.[0],
        parts = candidate?.content?.parts;
      if (Array.isArray(parts))
        delta = parts
          .filter((v) => !v?.thought)
          .map((v) => v?.text)
          .join("");
      finish = candidate?.finishReason ?? finish;
    }
    if (typeof delta === "string" && delta) {
      text += delta;
      onDelta?.(delta);
    }
  }
  c.signal.throwIfAborted();
  const counts = tokens(p, usage);
  if (
    !text.trim() ||
    !{
      chat: ["stop"],
      responses: ["completed"],
      anthropic: ["end_turn", "stop_sequence"],
      gemini: ["STOP"],
    }[p].includes(finish)
  )
    throw Object.assign(Error("输出不完整、受限或截断"), { usage: counts });
  return { text, usage: counts };
}
