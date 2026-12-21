import { _electron } from "playwright-core";
import { createServer } from "node:http";
import assert from "node:assert/strict";
import path from "node:path";
import fs from "node:fs";
const model = "lab/mock:1",
  requests = [];
const server = createServer(async (req, res) => {
  let body = "";
  for await (const c of req) body += c;
  requests.push([
    req.url,
    req.headers.authorization,
    body ? JSON.parse(body).model : null,
  ]);
  res.setHeader("Content-Type", "application/json");
  if (req.url === "/v1/models")
    res.end(JSON.stringify({ data: [{ id: model }] }));
  else if (req.url === "/v1/chat/completions")
    res.end(
      JSON.stringify({
        choices: [
          { message: { content: "已收到本地测试" }, finish_reason: "stop" },
        ],
        usage: { prompt_tokens: 48, completion_tokens: 8 },
      }),
    );
  else res.writeHead(404).end();
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const baseUrl = "http://127.0.0.1:" + server.address().port + "/v1";
const exe = process.argv[2];
let app;
try {
  app = await _electron.launch({
    executablePath: exe && path.resolve(exe),
    args: [
      ...(exe ? [] : ["."]),
      "--parliament-test",
      "--test-id=" + Date.now(),
    ],
    timeout: 20000,
  });
  const p = await app.firstWindow();
  p.setDefaultTimeout(8000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const click = (t) =>
    p
      .getByText(t, { exact: true })
      .first()
      .evaluate((b) => b.click());
  await p.waitForSelector(".composer");
  await p.locator('[title="账号管理"]').evaluate((b) => b.click());
  await click("添加账号");
  await p.locator("form select").first().selectOption("custom");
  await click("Ollama");
  await p.locator("form input[type=url]").fill(baseUrl);
  await p.getByLabel("认证方式").selectOption("bearer");
  await p.getByPlaceholder("粘贴密钥").fill("fixture-key");
  await p.getByLabel("默认模型").fill(model);
  await p.getByLabel("流式输出").uncheck();
  await p.waitForTimeout(250);
  fs.mkdirSync(".cache", { recursive: true });
  fs.writeFileSync(
    ".cache/custom.png",
    Buffer.from(
      await app.evaluate(async ({ BrowserWindow }) =>
        (await BrowserWindow.getAllWindows()[0].webContents.capturePage())
          .toPNG()
          .toString("base64"),
      ),
      "base64",
    ),
  );
  await click("保存账号");
  await p.waitForFunction(
    async () => (await desk.call("state")).accounts[0]?.models?.length === 1,
  );
  await click("检测");
  await p.waitForFunction(
    async () => (await desk.call("state")).accounts[0]?.check?.ok,
  );
  assert.ok(requests.every((r) => r[0] === "/v1/models"));
  await p.evaluate(async () => {
    const { call } = desk,
      s = await call("state"),
      a = s.accounts[0];
    if (a.key || a.secret || !a.hasKey)
      throw Error("credential handling failed");
    const member = await call("member", {
      name: "本地测试",
      handle: "local",
      account: a.id,
    });
    const roomId = s.rooms[0].id;
    await call("room", { id: roomId, members: [member.id] });
    await call("send", { roomId, text: "@local 测试" });
  });
  await p.waitForFunction(
    async () =>
      (await desk.call("state")).messages.at(-1)?.text === "已收到本地测试",
  );
  assert.deepEqual(requests.at(-1), [
    "/v1/chat/completions",
    "Bearer fixture-key",
    model,
  ]);
  const verified = await p.evaluate(async () => {
    const { call } = desk,
      s = await call("state"),
      a = s.accounts[0];
    try {
      await call("account", { ...a, baseUrl: a.baseUrl + "/other" });
      return false;
    } catch {}
    await call("account", { ...a, authType: "none" });
    return (
      !(await call("state")).accounts[0].hasKey && s.calls[0].usage.input === 48
    );
  });
  assert.ok(verified);
  assert.deepEqual(errors, []);
  console.log(
    "PASS isolated Electron custom account, discovery, check, mention, usage and secret lifecycle",
  );
} finally {
  server.closeAllConnections();
  server.close();
  if (app) await app.evaluate(({ app }) => app.exit()).catch(() => {});
}
