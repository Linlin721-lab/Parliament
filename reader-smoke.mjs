import { _electron } from "playwright-core";
import path from "node:path";
import fs from "node:fs";
import assert from "node:assert/strict";
const app = await _electron.launch({
  executablePath: path.resolve(
    process.argv[2] || "release/win-unpacked/Parliament.exe",
  ),
  args: ["--parliament-test", "--test-id=" + Date.now()],
});
try {
  const p = await app.firstWindow();
  p.setDefaultTimeout(4800);
  await p.waitForSelector(".composer");
  p.on("pageerror", (e) => console.log(e.message));
  for (const id of ["message", "complete"]) {
    await app.evaluate(({ BrowserWindow }, id) => {
      const w = BrowserWindow.getAllWindows()[0];
      w.webContents.setAudioMuted(true);
      w.webContents.send("chime", id);
    }, id);
    await p.waitForFunction((id) => document.getElementById(id).ended, id);
    console.log(
      id,
      await p.evaluate((id) => document.getElementById(id).duration, id),
    );
  }
  const pdf = path.resolve(".cache/test-read.pdf");
  const stream = "BT /F1 12 Tf 50 700 Td (READTEST) Tj ET";
  let data = "%PDF-1.4\n";
  const offsets = [];
  for (const o of [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "<< /Length " + stream.length + " >>\nstream\n" + stream + "\nendstream",
  ]) {
    offsets.push(data.length);
    data += offsets.length + " 0 obj\n" + o + "\nendobj\n";
  }
  fs.writeFileSync(
    pdf,
    data +
      "xref\n0 6\n0000000000 65535 f \n" +
      offsets.map((n) => String(n).padStart(10, "0") + " 00000 n \n").join("") +
      "trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n" +
      data.length +
      "\n%%EOF",
  );
  for (const file of [path.resolve("README.md"), pdf]) {
    await app.evaluate(({ dialog }, file) => {
      dialog.showOpenDialog = async () => ({ filePaths: [file] });
    }, file);
    await p.getByText("读文件", { exact: true }).click();
    await p.locator(".composer details").last().waitFor();
    await p.waitForTimeout(500);
    console.log((await p.locator(".composer").innerText()).slice(0, 220));
  }
  assert.match(await p.locator(".composer").textContent(), /READTEST/);
  await p.locator(".composer textarea").fill("分析");
  await p.locator(".composer textarea").press("Enter");
  await p.locator(".bubble").first().waitFor();
  console.log("OK");
} catch (e) {
  console.log(
    await (await app.firstWindow()).locator(".toast").allTextContents(),
  );
  throw e;
} finally {
  await app.evaluate(({ app }) => app.exit()).catch(() => {});
}
