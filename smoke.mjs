import { _electron } from "playwright-core";
import assert from "node:assert/strict";
import path from "node:path";
import fs from "node:fs";
const id = Date.now().toString();
const app = await _electron.launch({
  executablePath: process.argv[2] && path.resolve(process.argv[2]),
  args: [
    ...(process.argv[2] ? [] : ["."]),
    "--parliament-test",
    "--test-id=" + id,
  ],
  timeout: 15000,
});
try {
  const page = await app.firstWindow();
  const errors = [];
  page.on("pageerror", (e) => {
    console.error(e);
    errors.push(e);
  });
  page.on("console", (m) => {
    if (m.type() === "error") console.error(m.text().slice(0, 300));
  });
  page.setDefaultTimeout(12000);
  const click = (t) => page.getByText(t, { exact: true }).first().click();
  const btn = (t) =>
    page
      .locator('[title="' + t + '"]')
      .first()
      .click();
  await page.waitForSelector(".composer");
  const capture = async (name) =>
    fs.writeFileSync(
      ".cache/" + name + ".png",
      Buffer.from(
        await app.evaluate(async ({ BrowserWindow }) =>
          (await BrowserWindow.getAllWindows()[0].webContents.capturePage())
            .toPNG()
            .toString("base64"),
        ),
        "base64",
      ),
    );
  if (!process.env.SKIP_CAPTURE) await capture("initial");
  await btn("账号管理");
  await page.waitForSelector(".dialog");
  await click("添加账号");
  await page.locator(".dialog form select").first().selectOption("antigravity");
  await page.getByPlaceholder("例如 架构组 A").fill("模拟订阅");
  assert.equal(await page.locator("input[type=password]").count(), 0);
  await click("保存账号");
  await page.getByText("模拟订阅", { exact: true }).waitFor();
  await btn("关闭");
  await click("＋ 创建 AI 成员");
  await page.locator(".fields input").first().fill("架构师");
  await page.locator(".fields input").nth(1).fill("arch");
  await click("保存");
  await page.getByText("发消息", { exact: true }).waitFor();
  await click("加入当前群");
  await page.waitForSelector(".details .person:nth-of-type(3)");
  const box = page.locator(".composer textarea");
  await box.fill("@jiagou");
  await box.press("Enter");
  await page.getByLabel("arch 强度").selectOption("high");
  await page.getByLabel("arch 模型").fill("test-model");
  await box.focus();
  await box.press("End");
  await box.pressSequentially("Hello **Parliament**");
  await box.press("Enter");
  await page.locator(".bubble .mention").waitFor();
  const sent = await page.evaluate(async () =>
    (await desk.call("state")).messages.at(-1),
  );
  assert.deepEqual(sent.overrides[sent.mentions[0]], {
    effort: "high",
    model: "test-model",
  });
  await page.locator(".bubble .mention").click();
  await click("编辑资料");
  await page.locator(".fields input").first().fill("工程师");
  await click("保存");
  await page.getByText("@工程师", { exact: true }).waitFor();
  await btn("切换主题");
  if (!process.env.SKIP_CAPTURE) await capture("chat");
  for (const title of ["任务", "用量", "通讯录", "文件", "设置"]) {
    await btn(title);
    await page.waitForSelector(".dialog");
    await btn("关闭");
  }
  const actual = await page.evaluate(async () => {
    const { call } = window.desk;
    const { rooms } = await call("state");
    const roomId = rooms[0].id;
    await call("account", {
      name: "测试密钥隔离",
      provider: "google",
      key: "synthetic-only",
    });
    const a = (await call("state", { roomId })).accounts[0];
    const remote = await call("remote", { roomId, enable: true });
    await call("remote", { enable: false });
    return [
      a.hasKey,
      !a.secret && !a.key,
      remote.url.startsWith("https:"),
      (await call("backup")).startsWith("D:"),
    ];
  });
  assert.deepEqual(actual, [true, true, true, true]);
  assert.equal(errors.length, 0);
  console.log("desktop smoke passed");
} finally {
  await app.close();
}

