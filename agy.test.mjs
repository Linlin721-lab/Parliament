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
