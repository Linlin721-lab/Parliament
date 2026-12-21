import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { mkdtemp } from "node:fs/promises";
import { check, run } from "./providers.mjs";

test("模拟 API：交错请求凭据、思考内容、UTF-8 跨块、Token 分项", async (t) => {
  const mock = t.mock.method(globalThis, "fetch", async (url, opts) => {
    const google = url.startsWith("https://generativelanguage.googleapis.com/");
    const expected = google ? "alpha" : "beta";
    assert.equal(
      opts.headers[google ? "x-goog-api-key" : "Authorization"],
      google ? "alpha" : "Bearer beta",
    );
    assert.ok(!url.includes("alpha") && !opts.body.includes(expected));
    const rows = google
      ? [
          {
            candidates: [
              {
                content: {
                  parts: [{ thought: true, text: "隐藏" }, { text: "中文" }],
                },
                finishReason: "STOP",
              },
            ],
            usageMetadata: { promptTokenCount: 20, totalTokenCount: 24 },
          },
        ]
      : [
          {
            choices: [
              {
                delta: { content: "您好", reasoning_content: "隐藏" },
                finish_reason: "stop",
              },
            ],
          },
          {
            choices: [],
            usage: {
              prompt_tokens: 11,
              prompt_cache_hit_tokens: 3,
              completion_tokens: 2,
            },
          },
        ];
    const data = new TextEncoder().encode(
      rows.map((r) => "data: " + JSON.stringify(r) + "\r\n\r\n").join(""),
    );
    return new Response(
      new ReadableStream({
        start(c) {
          for (const b of data) c.enqueue(Uint8Array.of(b));
          c.close();
        },
      }),
    );
  });
  const output = ["", ""];
  const result = await Promise.all(
    ["google", "deepseek"].map((provider, i) =>
      run({
        account: { provider, key: i ? "beta" : "alpha" },
        prompt: "测试",
        onDelta: (s) => (output[i] += s),
      }),
    ),
  );
  assert.deepEqual(output, ["中文", "您好"]);
  assert.deepEqual(
    result.map((r) => r.usage),
    [
      { input: 20, output: 4, cached: null, write: null },
      { input: 11, output: 2, cached: 3, write: null },
    ],
  );
  assert.equal(mock.mock.calls.length, 2);
});
test("模拟 API：中止、错误脱敏、残缺回复", async (t) => {
  const account = { provider: "google", key: "private" };
  const mock = t.mock.method(globalThis, "fetch", async (url, opts) => {
    opts.signal.throwIfAborted();
    return new Response("private", { status: 429 });
  });
  await assert.rejects(run({ account, signal: AbortSignal.abort() }), {
    name: "AbortError",
  });
  await assert.rejects(run({ account }), /^Error: HTTP 429 频率或额度受限$/);
  mock.mock.mockImplementation(() =>
    Promise.resolve(
      new Response(
        'data: {"candidates":[{"content":{"parts":[{"text":"半句"}]}}]}\n\n',
      ),
    ),
  );
  await assert.rejects(run({ account }), /不完整/);
});
test(
  "真实本机 Codex：两个全新目录并行握手，不登录、不发生成请求",
  { skip: process.env.PARLIAMENT_CODEX_TEST !== "1" },
  async () => {
    const root = await mkdtemp(path.resolve(".cache/codex-smoke-"));
    const results = await Promise.all(
      ["A", "B"].map((id) =>
        check({ home: path.join(root, id), account: { provider: "codex" } }),
      ),
    );
    for (const r of results)
      assert.deepEqual(r, {
        ok: false,
        detail: "此独立目录尚未登录 ChatGPT",
        limits: null,
      });
  },
);

import { parseCodexEvent } from "./providers.mjs";
test("Codex 实时过程事件解析：命令、文件修改与增量输出", () => {
  const s1 = parseCodexEvent("item/started", {
    item: { id: "c1", type: "commandExecution", command: "npm test", status: "inProgress" },
  });
  assert.equal(s1.kind, "command");
  assert.equal(s1.state, "running");
  const s2 = parseCodexEvent("item/completed", {
    item: { id: "c1", type: "commandExecution", command: "npm test", exitCode: 0, status: "completed" },
  });
  assert.equal(s2.state, "done");
  assert.match(s2.title, /0/);
  const f1 = parseCodexEvent("item/completed", {
    item: { id: "f1", type: "fileChange", changes: [{ path: "core.mjs" }], status: "completed" },
  });
  assert.equal(f1.kind, "file");
  assert.match(f1.detail, /core\.mjs/);
  const d1 = parseCodexEvent("item/commandExecution/outputDelta", {
    itemId: "c1",
    delta: "42 pass",
  });
  assert.equal(d1.delta, "42 pass");
});
