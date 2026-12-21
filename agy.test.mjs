import test from "node:test";
import assert from "node:assert/strict";
import { parseResult, settings } from "./agy.mjs";
test("Antigravity 订阅限制和返回值", () => {
  assert.equal(settings.useG1Credits, false);
  assert.ok(settings.permissions.deny.includes("command(*)"));
  assert.throws(() => parseResult({ status: "ERROR", response: "partial" }));
  assert.deepEqual(
    parseResult({
      status: "SUCCESS",
      response: "你好",
      usage: { input_tokens: 10, cache_read_tokens: 5, output_tokens: 4 },
    }),
    { text: "你好", usage: { input: 15, cached: 5, output: 4, write: null } },
  );
});

import { fullSettings, parseStepEvent, resolveAgyExecutable } from "./agy.mjs";
test("Antigravity 完全权限配置、路径探测与实时步骤解析", () => {
  assert.equal(resolveAgyExecutable({ PARLIAMENT_AGY_PATH: "C:\\Custom\\agy.exe" }), "C:\\Custom\\agy.exe");
  assert.equal(fullSettings.useG1Credits, false);
  assert.equal(fullSettings.permissions, undefined);
  const ev = parseStepEvent({
    conversation_id: "conv-123",
    event: "step_update",
    step_update: {
      step_id: "s1",
      step_type: "command",
      tool_name: "run_command",
      command: "npm test",
      status: "running",
    },
  });
  assert.equal(ev.conversationId, "conv-123");
  assert.equal(ev.step.kind, "command");
  assert.equal(ev.step.state, "running");
  assert.match(ev.step.detail, /npm test/);
});
