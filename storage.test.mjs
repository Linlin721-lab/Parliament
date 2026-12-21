import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import fs from "node:fs";
import { resolveStorage } from "./storage.mjs";

const config = {
  legacy: ["D:\\"],
  exists: () => false,
  pick: () => {
    throw Error("unexpected picker");
  },
};
test("first run accepts any local drive, including C, and cancel creates nothing", () => {
  for (const parent of ["C:\\Users\\Example\\议会 数据", "D:\\", "Z:\\work"]) {
    const r = resolveStorage({ ...config, pick: () => parent });
    assert.equal(r.dir, path.join(parent, "ParliamentPreviewData"));
    assert.equal(r.persist, true);
  }
  assert.equal(resolveStorage({ ...config, pick: () => "" }), null);
  assert.throws(() => resolveStorage({ ...config, pick: () => "::virtual" }));
});
test("override is temporary, saved profile and legacy DB bypass the picker", () => {
  const saved = "E:\\my data";
  const r = resolveStorage({ ...config, saved, override: "F:\\temp" });
  assert.equal(r.parent, "F:\\temp");
  assert.equal(r.persist, false);
  assert.throws(() => resolveStorage({ ...config, saved }), /原数据目录/);
  assert.equal(
    resolveStorage({ ...config, saved, exists: () => true }).parent,
    saved,
  );
  assert.equal(
    resolveStorage({ ...config, exists: () => true }).parent,
    "D:\\",
  );
});
test("never take over unrelated folders", () => {
  fs.mkdirSync(".cache", { recursive: true });
  const override = fs.mkdtempSync(path.resolve(".cache", "storage-"));
  const dir = path.join(override, "ParliamentPreviewData");
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, "unrelated.txt"), "keep");
  assert.throws(
    () => resolveStorage({ ...config, override, exists: fs.existsSync }),
    /同名非空/,
  );
});
