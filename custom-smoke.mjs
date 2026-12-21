import { _electron } from "playwright-core";
import { createServer } from "node:http";
import assert from "node:assert/strict";
import path from "node:path";
import fs from "node:fs";
const model = "lab/mock:1",
  requests = [];
const payloads=[];
const server = createServer(async (req, res) => {
  let body = "";
  for await (const c of req) body += c;
  if(body) payloads.push(JSON.parse(body));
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
          { message: { content: body.includes("data:image/") ? "视觉核查事实摘要：蓝色圆点42" : "已收到本地测试" }, finish_reason: "stop" },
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
  assert.equal((await p.evaluate(()=>desk.call("appInfo"))).version,"0.2.6.1");
  await p.keyboard.press("Escape");
  await p.locator(".bubble").filter({hasText:"已收到本地测试"}).first().waitFor();
  await p.locator('[title*="/verify"]').first().evaluate(b=>b.click());
  await p.getByText(/发起独立验收/).waitFor();
  await p.locator('label:has-text("验收基准方案") select').selectOption({index:1});
  await p.locator('input[type=file][accept*="image"]').last().setInputFiles(".cache/custom.png");
  await p.getByText(/发起独立验收/).click();
  await p.waitForFunction(async()=> (await desk.call("state")).calls.length>=2);
  await p.waitForFunction(async()=> (await desk.call("state")).messages.at(-1)?.text==="已收到本地测试");
  const last=JSON.stringify(payloads.at(-1));
  assert.match(last,/交付独立验收任务/);
  assert.match(last,/视觉待人工/);
  assert.doesNotMatch(last,/data:image/);
  await p.evaluate(async()=>{
    const s=await desk.call("state"),a=s.accounts[0],roomId=s.rooms[0].id;
    await desk.call("account",{...a,id:undefined,name:"视觉",vision:"yes",key:"fixture-key"});
    const v=(await desk.call("state")).accounts.find(a=>a.name==="视觉");
    const vm=await desk.call("member",{name:"看图",handle:"eyes",account:v.id});
    await desk.call("room",{id:roomId,members:[...s.rooms[0].members,vm.id]});
    await desk.call("send",{roomId,text:"/verify 自动化测试 "+"长".repeat(4300),attachments:[{name:"a.png",body:"data:image/png;base64,iVBORw0KGgo="}]});
  });
  await p.waitForFunction(async()=>{const s=await desk.call("state");return s.calls.length>=4 && s.messages.at(-1)?.text==="已收到本地测试"});
  assert.match(JSON.stringify(payloads[2]),/data:image/);
  assert.match(JSON.stringify(payloads[3]),/蓝色圆点42/);
  assert.match(JSON.stringify(payloads[3]),/自动化验收脚本/);
  assert.doesNotMatch(JSON.stringify(payloads[3]),/data:image/);
  const verified = await p.evaluate(async () => {
    const { call } = desk,
      s = await call("state"),
      a = s.accounts.find(x=>x.name!=="视觉");
    try {
      await call("account", { ...a, baseUrl: a.baseUrl + "/other" });
      return false;
    } catch {}
    await call("account", { ...a, authType: "none" });
    return (
      !(await call("state")).accounts.find(x=>x.name!=="视觉").hasKey && s.calls[0].usage.input === 48
    );
  });
  assert.ok(verified);
  assert.deepEqual(errors, []);
  console.log(
    "PASS isolated Electron custom account, discovery, check, mention, usage and secret lifecycle",
  );
} catch(e){console.error(e.stack.slice(0,550),payloads.map(x=>JSON.stringify(x).length));process.exitCode=1} finally {
  server.closeAllConnections();
  server.close();
  if (app) await app.evaluate(({ app }) => app.exit()).catch(() => {});
}
