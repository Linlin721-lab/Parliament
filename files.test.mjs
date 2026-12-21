import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { initFiles } from "./files.mjs";

const agent = { id: "A", access: "propose", workdir: "src" };
function setup(t) {
  const cache = path.resolve(".cache");
  fs.mkdirSync(cache, { recursive: true });
  const tmp = fs.mkdtempSync(path.join(cache, "files-test-"));
  const root = path.join(tmp, "project"),
    home = path.join(root, "vault");
  fs.mkdirSync(home, { recursive: true });
  fs.mkdirSync(path.join(root, "src"));
  const room = { id: "room", roots: [root] };
  const db = new DatabaseSync(path.join(home, "test.sqlite"));
  t.after(() => {
    db.close();
    assert.equal(path.dirname(tmp), cache);
    assert.ok(path.basename(tmp).startsWith("files-test-"));
    fs.rmSync(tmp, { recursive: true, force: true });
  });
  const files = initFiles(db, home);
  const call = (action, p = {}, actor = null, r = room) =>
    files("files." + action, p, r, actor);
  return { root, room, call, db, home };
}
test("approval, conflicting proposals and restoration", (t) => {
  const { call, root, room, db, home } = setup(t);
  const file = "src/sub/你好.txt",
    abs = path.join(root, file);
  const send = (content, base = null) =>
    call("propose", { path: file, content, base }, agent);
  const first = send("你好\r\n");
  assert.equal(fs.existsSync(abs), false);
  assert.throws(() => call("approve", first, agent));
  assert.throws(() => call("approve", first, null, { ...room, id: "other" }));
  assert.throws(() => call("approve", first, null, { ...room, roots: [] }));
  call("approve", first);
  assert.throws(() => call("approve", first));
  const { content, hash } = call("read", { path: file }, agent);
  assert.equal(content, "你好\r\n");
  assert.throws(() => send("旧版"));
  const a = send("v2", hash),
    b = send("v3", hash);
  assert.ok(call("diff", a).changes.some((x) => x.added && x.value === "v2"));
  call("approve", a);
  assert.throws(() => call("approve", b), /冲突/);
  assert.equal(fs.readFileSync(abs, "utf8"), "v2");
  assert.deepEqual(
    call("history").map((x) => x.state),
    ["conflict", "applied", "applied"],
  );
  call("approve", call("restore", a));
  assert.equal(fs.readFileSync(abs, "utf8"), content);
  call("approve", call("restore", first));
  assert.equal(fs.existsSync(abs), false);
  call("approve", call("restore", { ...first, side: "after" }));
  assert.equal(fs.readFileSync(abs, "utf8"), content);
  const c = send("c", hash);
  db.prepare("UPDATE file_changes SET state='writing' WHERE id=?").run(c.id);
  const history = initFiles(db, home)("files.history", {}, room, null);
  assert.equal(history[0].state, "interrupted");
});
test("deny access out of scope, protected paths, aliases and links", (t) => {
  const { root, call } = setup(t);
  const write = (name) => fs.writeFileSync(path.join(root, name), "secret");
  write("src/a.txt");
  write("src/.env");
  write("b.txt");
  fs.linkSync(path.join(root, "b.txt"), path.join(root, "src/link"));
  fs.symlinkSync(
    path.join(root, "vault"),
    path.join(root, "src/junction"),
    "junction",
  );
  assert.deepEqual(call("list", {}, agent).entries, [
    { name: "a.txt", dir: false },
  ]);
  assert.throws(() => call("list", {}, { ...agent, access: "none" }));
  for (const file of [
    "src/../b.txt",
    "src\\..\\b.txt",
    "src/.env",
    "src/link",
    "src/junction/test.sqlite",
    "src/a.txt:stream",
    "b.txt",
    "src/con.txt",
    "src/x~1",
    "src/a.txt.",
    "src/a.txt ",
    "src/.. /b",
    "src//a.txt",
    "/b.txt",
    "src/Ｃ/../a.txt",
  ]) {
    assert.throws(
      () =>
        call("propose", { path: file, content: "write", base: null }, agent),
      file,
    );
    assert.throws(() => call("read", { path: file }, agent), file);
  }
  assert.throws(() => call("read", { path: "vault/test.sqlite" }), /授权目录/);
  assert.throws(() => call("history", {}, agent));
  const payload = { path: "src/new", content: "x", base: null };
  assert.throws(() => call("propose", payload, { ...agent, access: "read" }));
  const proposal = call("propose", payload, agent);
  call("reject", proposal);
  assert.throws(() => call("approve", proposal));
});
test("external changes, source snapshots and sensitive directories", (t) => {
  const { root, call } = setup(t);
  const rel = "src/module.js",
    file = path.join(root, rel);
  const before = "export const value = 1;";
  fs.writeFileSync(file, before);
  const { hash } = call("read", { path: rel }, agent);
  const proposal = call(
    "propose",
    { path: rel, base: hash, content: "export const value = 2;" },
    agent,
  );
  fs.writeFileSync(file, "external edit");
  assert.throws(() => call("approve", proposal), /冲突/);
  assert.equal(fs.readFileSync(file, "utf8"), "external edit");
  const change = call("diff", proposal);
  assert.equal(change.author, agent.id);
  assert.equal(change.changes[0].value, before);
  fs.writeFileSync(file, Buffer.from([0xff]));
  assert.throws(() => call("read", { path: rel }, agent), /UTF-8/);
  assert.throws(() =>
    call(
      "propose",
      { path: "src/big", base: null, content: "x".repeat(262145) },
      agent,
    ),
  );
  const priv = { ...agent, workdir: "" };
  assert.throws(() =>
    call(
      "propose",
      { path: "vault/secrets", base: null, content: "test" },
      priv,
    ),
  );
  assert.throws(() =>
    call("propose", { path: "src/new", content: "test" }, priv),
  );
});

test("full access direct write and delete stay audited, restorable and sandboxed", (t) => {
  const { root, call } = setup(t);
  const fullAgent = { id: "F", access: "full", workdir: "src" };
  const rel = "src/direct.txt",
    abs = path.join(root, rel);
  const w1 = call("write", { path: rel, content: "初版", note: "直写" }, fullAgent);
  assert.equal(fs.readFileSync(abs, "utf8"), "初版");
  assert.equal(call("history")[0].state, "applied");
  call("write", { path: rel, content: "二版", note: "更新" }, fullAgent);
  assert.equal(fs.readFileSync(abs, "utf8"), "二版");
  const del = call("delete", { path: rel, note: "删除" }, fullAgent);
  assert.equal(fs.existsSync(abs), false);
  // 可从变更历史恢复已删除文件
  call("approve", call("restore", del));
  assert.equal(fs.readFileSync(abs, "utf8"), "二版");
  // propose 与 read 不能直接写删
  assert.throws(() => call("write", { path: rel, content: "x" }, agent));
  assert.throws(() => call("delete", { path: rel }, agent));
  // 完全权限仍不能触碰受保护文件或越界目录
  assert.throws(() => call("write", { path: "src/.env", content: "x" }, fullAgent));
  assert.throws(() => call("write", { path: "b.txt", content: "x" }, fullAgent));
  assert.throws(() =>
    call("write", { path: "vault/hack.txt", content: "x" }, { ...fullAgent, workdir: "" }),
  );
  assert.ok(w1.id);
});
