import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import {
  normalizeCustom,
  customCheck,
  customModels,
  customRun,
} from "./custom.mjs";
async function local(t) {
  const events = [];
  const server = http.createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const body = raw ? JSON.parse(raw) : {};
    const [protocol] = req.url.slice(1).split("/");
    events.push({ body, headers: req.headers, url: req.url });
    if (protocol === "redirect") {
      res.writeHead(302, { location: "/chat/models" });
      res.end();
      return;
    }
    if (protocol === "denied") {
      res.writeHead(401);
      res.end("do-not-show");
      return;
    }
    if (protocol === "slow") return;
    if (req.method === "GET") {
      res.end(
        JSON.stringify(
          protocol === "gemini"
            ? { models: [{ name: "models/bot" }] }
            : { data: [{ id: "bot" }] },
        ),
      );
      return;
    }
    const output = {
      chat: {
        choices: [{ message: { content: "你好" }, finish_reason: "stop" }],
        usage: { prompt_tokens: 10, completion_tokens: 3 },
      },
      anthropic: {
        content: [{ type: "text", text: "你好" }],
        stop_reason: "end_turn",
        usage: {
          input_tokens: 6,
          cache_read_input_tokens: 3,
          cache_creation_input_tokens: 1,
          output_tokens: 3,
        },
      },
      responses: {
        status: "completed",
        output: [{ content: [{ type: "output_text", text: "你好" }] }],
        usage: { input_tokens: 10, output_tokens: 3 },
      },
      gemini: {
        candidates: [
          {
            content: {
              parts: [{ thought: true, text: "hidden" }, { text: "你好" }],
            },
            finishReason: "STOP",
          },
        ],
        usageMetadata: { promptTokenCount: 10, totalTokenCount: 13 },
      },
    };
    if (protocol === "broken") {
      res.end('{"choices":[{"message":{"content":"bad"}}]}');
      return;
    }
    if (!body.stream && !req.url.includes("streamGenerateContent")) {
      res.end(JSON.stringify(output[protocol]));
      return;
    }
    const frames = {
      chat: [
        { choices: [{ delta: { content: "你好" }, finish_reason: "stop" }] },
        { choices: [], usage: output.chat.usage },
      ],
      responses: [
        { type: "response.output_text.delta", delta: "你好" },
        { type: "response.completed", response: output.responses },
      ],
      anthropic: [
        { type: "message_start", message: { usage: output.anthropic.usage } },
        {
          type: "content_block_delta",
          delta: { type: "text_delta", text: "你好" },
        },
        {
          type: "message_delta",
          delta: { stop_reason: "end_turn" },
          usage: { output_tokens: 3 },
        },
      ],
      gemini: [output.gemini],
    };
    res.writeHead(200, { "content-type": "text/event-stream; charset=UTF-8" });
    for (const item of frames[protocol]) {
      const bytes = Buffer.from(
        "event: chunk\r\ndata: " + JSON.stringify(item) + "\r\n\r\n",
      );
      const pos = bytes.indexOf("你") + 2;
      res.write(bytes.subarray(0, pos));
      res.write(bytes.subarray(pos));
    }
    res.end("data: [DONE]\n\n");
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  return { events, base: "http://127.0.0.1:" + server.address().port + "/" };
}
test("自定义地址 · 禁止非回环明文、内嵌凭据和端点混用", () => {
  for (const baseUrl of [
    "http://example.org",
    "https://someone:pass@example.org",
    "file:///tmp",
    "https://example.org?k=a",
    "https://example.org#k",
    "https://example.org/v1/messages",
    "http://localhost.example.com",
  ])
    assert.throws(() => normalizeCustom({ baseUrl }));
  assert.deepEqual(
    normalizeCustom({
      baseUrl: "https://example.org/path/v1///",
      key: "hidden",
    }),
    {
      baseUrl: "https://example.org/path/v1",
      protocol: "chat",
      authType: "bearer",
      stream: true,
    },
  );
});
test("自定义服务 · 真实本地 HTTP 桩并发验证四协议 SSE、JSON、认证和用量", async (t) => {
  const { base, events } = await local(t);
  await Promise.all(
    ["chat", "responses", "anthropic", "gemini"].flatMap((protocol) =>
      [true, false].map(async (stream) => {
        const account = {
          baseUrl: base + protocol + "/v1",
          protocol,
          model: "bot",
          stream,
          key: "test-" + protocol,
        };
        const deltas = [];
        const result = await customRun({
          account,
          prompt: "test",
          onDelta: (t) => deltas.push(t),
        });
        assert.equal(result.text, "你好");
        assert.equal(deltas.join(""), "你好");
        assert.equal(result.usage.input, 10);
        assert.equal(result.usage.output, 3);
        if (protocol === "anthropic") assert.equal(result.usage.write, 1);
        assert.deepEqual(await customModels({ account }), [{ id: "bot" }]);
      }),
    ),
  );
  assert.equal(events.length, 16);
  for (const { headers, url } of events) {
    const protocol = url.split("/")[1];
    const credentials = [
      headers.authorization,
      headers["x-api-key"],
      headers["x-goog-api-key"],
    ].filter(Boolean);
    assert.deepEqual(credentials, [
      (["anthropic", "gemini"].includes(protocol) ? "" : "Bearer ") +
        "test-" +
        protocol,
    ]);
  }
});
test("自定义服务 · 拒绝重定向、错误脱敏、无密钥、取消与截断", async (t) => {
  const { base, events } = await local(t);
  const opts = (name) => ({
    account: {
      baseUrl: base + name,
      protocol: "chat",
      model: "bot",
      authType: "none",
      key: "do-not-show",
    },
  });
  for (const name of ["denied", "redirect"]) {
    const r = await customCheck(opts(name));
    assert.equal(r.ok, false);
    assert.doesNotMatch(r.detail, /do-not-show/);
  }
  assert.equal(events.length, 2);
  assert.equal(events[0].headers.authorization, undefined);
  await assert.rejects(customRun(opts("broken")), /不完整/);
  await assert.rejects(
    customRun({ ...opts("slow"), signal: AbortSignal.timeout(60) }),
    { name: "TimeoutError" },
  );
});
