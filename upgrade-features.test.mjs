import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { mkdtempSync, rmSync } from "node:fs";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { createCore } from "./core.mjs";
import { readOnlySettings } from "./agy.mjs";
import { parsePackCommand } from "./orders.mjs";
import {
  killProcessTree,
  createStderrTail,
  createDeltaCoalescer,
} from "./proc-guard.mjs";
import {
  extractMentionWindow,
  formatHarnessPrompt,
  savePlanToWorkspace,
} from "./harness.mjs";

test("proc-guard：stderr 摘要、delta 批合并与进程树防误杀", () => {
  const s = new PassThrough();
  const tail = createStderrTail(s, 128);
  s.write("\x1b[31mError: auth expired\x1b[0m\nline two\n");
  assert.match(tail.summary(), /Error: auth expired/);
  assert.ok(!tail.summary().includes("\x1b"));

  const out = [];
  const c = createDeltaCoalescer((t) => out.push(t), { maxChars: 10, flushMs: 500 });
  c.push("ab");
  c.push("cd");
  assert.deepEqual(out, []);
  c.flush();
  assert.deepEqual(out, ["abcd"]);

  const calls = [];
  const fakeChild = { pid: 999999, exitCode: null, signalCode: null, killed: false, kill: () => {} };
  const ok = killProcessTree(fakeChild, {
    platform: "win32",
    protectedPids: [12345],
    spawnImpl: (prog, args) => {
      calls.push([prog, args]);
      const ee = new EventEmitter();
      ee.unref = () => {};
      return ee;
    },
  });
  assert.equal(ok, true);
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0][1], ["/pid", "999999", "/t", "/f"]);

  let selfKilled = false;
  const selfGuard = killProcessTree(
    { pid: process.pid, exitCode: null, signalCode: null, killed: false, kill: () => { selfKilled = true; } },
    { platform: "win32", spawnImpl: () => { throw Error("should not taskkill self"); } },
  );
  assert.equal(selfGuard, false);
  assert.equal(selfKilled, true);
});

test("agy 只读设置、/pack 解析、点名窗口防截断与方案落盘", () => {
  assert.equal(readOnlySettings.useG1Credits, false);
  assert.ok(readOnlySettings.permissions.deny.includes("write_file(*)"));
  assert.ok(readOnlySettings.permissions.deny.includes("command(*)"));
  assert.ok(!readOnlySettings.permissions.deny.includes("read_file(*)"));

  assert.deepEqual(parsePackCommand("/pack 侧重边界条件"), { focus: "侧重边界条件" });
  assert.deepEqual(parsePackCommand("@codex 收敛方案"), { focus: "" });
  assert.equal(parsePackCommand("普通消息"), null);

  const longMsg = "A".repeat(2500) + " 请 @[m1] 核对并发边界 " + "B".repeat(2500);
  const win = extractMentionWindow(longMsg, { id: "m1", handle: "codex", name: "Codex" }, 1200);
  assert.ok(win.length <= 1300);
  assert.match(win, /@\[m1\] 核对并发边界/);

  const tmp = mkdtempSync(path.join(path.dirname(process.cwd()), "parliament-plan-test-"));
  const repo = path.join(tmp, "repo");
  const data = path.join(tmp, "data");
  fs.mkdirSync(repo, { recursive: true });
  fs.mkdirSync(data, { recursive: true });
  try {
    const saved = savePlanToWorkspace({ content: "# 终版方案\n1. 步骤一", title: "议会升级", roots: [repo], dataDir: data });
    assert.ok(fs.existsSync(saved.path));
    assert.match(saved.relative, /^docs\/plans\/plan-\d{8}-\d{4}-/);
    assert.match(saved.harnessHint, /docs\\plans\\/);
    const prompt = formatHarnessPrompt({ text: "# 方案", room: { roots: [repo], memoryMd: "红线1" }, planPath: saved.path });
    assert.match(prompt, /红线1/);
    assert.match(prompt, /终版实施方案/);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test("core：原生只读、持久会话增量历史、MEMORY、回退与收敛方案", async () => {
  const tmp = mkdtempSync(path.join(os.tmpdir(), "parliament-core-upg-"));
  const dataDir = path.join(tmp, "data");
  const repoDir = path.join(tmp, "repo");
  fs.mkdirSync(repoDir, { recursive: true });
  const runs = [];
  const busyEvents = [];
  const core = createCore({
    dir: dataDir,
    seal: (s) => s,
    unseal: (s) => s,
    onBusyChange: (b) => busyEvents.push(b),
    provider: {
      async run(opts) {
        runs.push(opts);
        return {
          text: runs.length === 1 ? "第一轮已查证源码" : "第二轮增量补充方案",
          usage: { input: 10, output: 5, cached: 4, write: null },
          sessionId: "thread-abc",
          resumed: !!opts.resumeSessionId,
        };
      },
    },
  });
  try {
    await core.call("account", { name: "Codex1", provider: "codex", model: "gpt-5" });
    const acc = (await core.call("state")).accounts[0];
    const m = await core.call("member", {
      name: "参谋甲",
      handle: "m1",
      account: acc.id,
      access: "read",
    });
    const st0 = await core.call("state");
    const roomId = st0.rooms[0].id;
    await core.call("room", { ...st0.rooms[0], members: [m.id], roots: [repoDir] });
    await core.call("saveMemory", { roomId, memoryMd: "红线：只改指定模块" });

    await core.call("send", { roomId, text: "@m1 先评估模块结构" });
    await new Promise((r) => setTimeout(r, 80));
    assert.equal(runs.length, 1);
    assert.equal(runs[0].accessMode, "read");
    assert.equal(runs[0].fullAccess, false);
    assert.equal(runs[0].workspace, repoDir);
    assert.equal(runs[0].resumeSessionId, "");
    assert.match(runs[0].prompt, /红线：只改指定模块/);

    await core.call("send", { roomId, text: "@m1 补充性能验收点" });
    await new Promise((r) => setTimeout(r, 80));
    assert.equal(runs.length, 2);
    assert.equal(runs[1].resumeSessionId, "thread-abc");
    assert.match(runs[1].prompt, /<quoted_room_history>/);
    assert.ok(runs[1].fullPrompt);

    await core.call("send", { roomId, text: "/pack 聚焦核心风险" });
    await new Promise((r) => setTimeout(r, 80));
    assert.equal(runs.length, 3);
    assert.match(runs[2].prompt, /可直接交给 Harness/);

    const st1 = await core.call("state", { roomId });
    const firstUserMsg = st1.messages.find((v) => v.author === "me");
    const rw = await core.call("rewind", { roomId, id: firstUserMsg.id, removeAfter: true });
    assert.ok(rw.removedCount >= 4);
    assert.match(rw.text, /先评估模块结构/);
    const st2 = await core.call("state", { roomId });
    assert.equal(st2.messages.length, 0);
    assert.deepEqual(st2.rooms[0].sessions || {}, {});
    assert.ok(busyEvents.includes(true) && busyEvents.at(-1) === false);
  } finally {
    core.close();
    rmSync(tmp, { recursive: true, force: true });
  }
});
