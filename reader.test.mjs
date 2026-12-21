import test from "node:test";
import assert from "node:assert/strict";
import { extract } from "./reader.mjs";
import { zipSync, strToU8 } from "fflate";
import { createAlerts } from "./alerts.mjs";
test("普通消息、任务成果双音与节流", () => {
  let time = 0,
    played = [];
  const a = createAlerts({ clock: () => time, play: (k) => played.push(k) });
  a.incoming();
  a.incoming("任务待验收");
  a.incoming("任务待验收");
  time += 1700;
  a.incoming("任务中断 · 需要处理");
  time += 1700;
  a.incoming("文件提案待审批");
  assert.deepEqual(played, ["message", "complete", "message", "complete"]);
});
test("解析 Office、代码与长文截取", async () => {
  const zip = (o) =>
    zipSync(
      Object.fromEntries(Object.entries(o).map(([k, v]) => [k, strToU8(v)])),
    );
  assert.equal(
    (
      await extract(
        zip({ "word/document.xml": "<w:p><w:t>示例&amp;项目</w:t></w:p>" }),
        "a.docx",
      )
    ).text,
    "示例&项目",
  );
  assert.match(
    (
      await extract(
        zip({ "ppt/slides/slide1.xml": "<a:p><a:t>幻灯</a:t></a:p>" }),
        "a.pptx",
      )
    ).text,
    /幻灯/,
  );
  assert.match(
    (
      await extract(
        zip({
          "xl/sharedStrings.xml": "<si><t>内容</t></si>",
          "xl/worksheets/sheet1.xml": '<row><c r="B1" t="s"><v>0</v></c></row>',
        }),
        "a.xlsx",
      )
    ).text,
    /B1=内容/,
  );
  assert.equal(
    (await extract(Buffer.from("好".repeat(41000)), "a.txt")).text.length,
    40000,
  );
  await assert.rejects(extract(Buffer.from([0, 1, 2]), "binary"));
});
