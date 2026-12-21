import { createCore } from "./core.mjs";
import { _electron } from "playwright-core";
import assert from "node:assert/strict";
import path from "node:path";
import fs from "node:fs";
const dir = fs.mkdtempSync(path.resolve("测试 项目-"));
const file = path.join(dir, "PROJECT_STATE.md");
fs.writeFileSync(file, "# 项目交接示例");
const id = Date.now();
const core = createCore({
  dir: path.resolve(".cache/desktop-test/" + id),
  provider: {},
});
const m = await core.call("member", { name: "tester", handle: "tester" });
await core.call("room", {
  id: (await core.call("state")).rooms[0].id,
  members: [m.id],
  dm: false,
});
core.close();
const app = await _electron.launch({
  executablePath: path.resolve(
    process.argv[2] || "release/win-unpacked/Parliament.exe",
  ),
  args: ["--parliament-test", "--test-id=" + id],
});
try {
  const p = await app.firstWindow();
  p.setDefaultTimeout(6500);
  const box = p.locator(".composer textarea");
  await box.fill("@tester " + dir);
  await p
    .locator(".composer")
    .getByText(/只读|可读取此项目/)
    .first()
    .waitFor();
  await p
    .locator(".composer")
    .getByText(/交接书 PROJECT_STATE/)
    .waitFor();
  await p.getByText("只发文字").click();
  await p.getByText("允许读取").click();
  await box.press("Enter");
  await p.getByText("自动交接 ✓", { exact: true }).click();
  await p.getByText("交接已关", { exact: true }).click();
  await p.getByText("暂停资料", { exact: true }).click();
  await p.getByText("恢复资料", { exact: true }).click();
  await p.getByText("忘记资料", { exact: true }).click();
  await p.getByText("记住资料", { exact: true }).click();
  await p.getByText("暂停资料", { exact: true }).waitFor();
  await box.fill("@tester " + file);
  await box.press("Enter");
  await p.getByText("已关联", { exact: true }).nth(1).waitFor();
  const doc =
    "<!-- MC-HANDOFF-BEGIN TEST -->\n# 示例\n## 1 请从这里接手\n示例\n<!-- MC-HANDOFF-END TEST -->";
  for (const mode of ["drop", "paste"]) {
    await box.fill("@tester ");
    await box.evaluate(
      (node, { mode, doc }) => {
        const data = new DataTransfer();
        if (mode === "drop") {
          data.items.add(
            new File([doc], "PROJECT_STATE.md", { type: "text/markdown" }),
          );
          node.dispatchEvent(
            new DragEvent(mode, {
              dataTransfer: data,
              bubbles: true,
              cancelable: true,
            }),
          );
        } else {
          data.setData("text/plain", doc);
          node.dispatchEvent(
            new ClipboardEvent(mode, {
              clipboardData: data,
              bubbles: true,
              cancelable: true,
            }),
          );
        }
      },
      { mode, doc },
    );
    await p.locator(".composer details").waitFor();
    assert.match(
      await p.locator(".composer details").textContent(),
      /MC-HANDOFF-END/,
    );
    await box.press("Enter");
    await p.locator(".composer details").waitFor({ state: "detached" });
  }
  const s = await p.evaluate(() => desk.call("state"));
  assert.equal(s.calls.length, 0);
  assert.equal(s.messages.filter((m) => m.attachments?.[0]?.shared).length, 2);
  console.log("project, path, drop, paste OK");
} finally {
  fs.unlinkSync(file);
  fs.rmdirSync(dir);
  await app.evaluate(({ app }) => app.exit()).catch(() => {});
}
