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

import { DatabaseSync } from "node:sqlite";
import {
  listDrives,
  validateParent,
  inspectStorage,
  migrateStorage,
} from "./storage.mjs";
test("drives discovery, setup inspection and safe copy migration", (t) => {
  const drives = listDrives();
  assert.ok(drives.length >= 1);
  assert.equal(drives.filter((d) => d.recommended).length, 1);
  assert.equal(inspectStorage({ override: "", saved: "", legacy: [], exists: () => false }).ready, false);
  fs.mkdirSync(".cache", { recursive: true });
  const tmp = fs.mkdtempSync(path.resolve(".cache", "migrate-"));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const srcParent = path.join(tmp, "old"),
    dstParent = path.join(tmp, "new"),
    installDir = path.join(tmp, "app");
  fs.mkdirSync(path.join(srcParent, "ParliamentPreviewData", "accounts"), { recursive: true });
  fs.mkdirSync(dstParent, { recursive: true });
  fs.mkdirSync(installDir, { recursive: true });
  assert.throws(
    () => validateParent(installDir, { execDir: installDir }),
    /安装目录外/,
  );
  const srcDir = path.join(srcParent, "ParliamentPreviewData");
  fs.writeFileSync(path.join(srcDir, "accounts", "marker.txt"), "ok");
  const db = new DatabaseSync(path.join(srcDir, "parliament.db"));
  db.exec("CREATE TABLE records(id TEXT PRIMARY KEY); INSERT INTO records VALUES('r1')");
  const res = migrateStorage({
    fromDir: srcDir,
    toParent: dstParent,
    mode: "copy",
    db,
    persist: false,
    secure: false,
  });
  db.close();
  assert.equal(fs.existsSync(path.join(srcDir, "parliament.db")), true);
  assert.equal(fs.readFileSync(path.join(res.dir, "accounts", "marker.txt"), "utf8"), "ok");
  const dstDb = new DatabaseSync(path.join(res.dir, "parliament.db"), { readOnly: true });
  assert.equal(dstDb.prepare("SELECT id FROM records").get().id, "r1");
  dstDb.close();
});
