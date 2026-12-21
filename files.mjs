import fs from "node:fs";
import path from "node:path";
import { isUtf8 } from "node:buffer";
import { createHash, randomUUID } from "node:crypto";
import { diffLines } from "diff";

const limit = 256 * 1024;
const fullLimit = 2 * 1024 * 1024;
const hash = (str) =>
  str === null ? null : createHash("sha256").update(str).digest("hex");
const check = (ok, why) => {
  if (!ok) throw Error(why);
};
export const inside = (root, dest) => {
  const rel = path.relative(root, dest);
  return (
    !path.isAbsolute(rel) && rel !== ".." && !rel.startsWith(".." + path.sep)
  );
};
export const legal = (name) =>
  name.length &&
  name.length <= 255 &&
  !/[<>:"/\\|?*\x00-\x1f~]|[. ]$/u.test(name) &&
  !/^(?:con|prn|aux|nul|conin\$|conout\$|com[0-9¹²³]|lpt[0-9¹²³]) *(?:\.|$)/i.test(
    name,
  ) &&
  !/^(?:\.git|\.ssh|\.aws|\.codex|\.env(?:\..*)?|\.npmrc|\.netrc|auth\.json|credentials\.json|id_rsa|id_ed25519|.*\.(?:key|pfx|pem))$/i.test(
    name,
  );
function parts(value) {
  check(typeof value === "string" && value.length < 2048, "路径无效");
  if (!value) return [];
  const names = value.replaceAll("\\", "/").split("/");
  check(names.every(legal), "路径无效或含受保护文件");
  return names;
}
export function inspect(file) {
  const st = fs.lstatSync(file, { throwIfNoEntry: false });
  if (st)
    check(
      !st.isSymbolicLink() &&
        (st.isDirectory() || (st.isFile() && st.nlink === 1)) &&
        path.relative(file, fs.realpathSync.native(file)) === "",
      "禁止访问链接或特殊文件",
    );
  return st;
}
function snapshot(file, maxSize = limit) {
  const st = inspect(file);
  if (!st) return null;
  check(
    st.isFile() && st.size <= maxSize,
    maxSize === limit
      ? "仅支持 256 KiB 以内的文本文件"
      : "仅支持 2 MiB 以内的文本文件",
  );
  const buf = fs.readFileSync(file);
  check(isUtf8(buf) && !buf.includes(0), "仅支持 UTF-8 文本");
  return buf.toString();
}

export function initFiles(db, dataDir) {
  db.exec(`CREATE TABLE IF NOT EXISTS file_changes(
    id TEXT PRIMARY KEY, room TEXT, root TEXT, path TEXT, author TEXT,
    note TEXT, created INTEGER, state TEXT, prev TEXT, next TEXT, decided INTEGER
  );
  CREATE INDEX IF NOT EXISTS changes_room ON file_changes(room,created DESC);
  UPDATE file_changes SET state='interrupted' WHERE state='writing'`);
  const update = db.prepare(
    "UPDATE file_changes SET state=?,decided=? WHERE id=?",
  );
  function dispatch(action, p, room, actor) {
    check(room?.id && Array.isArray(room.roots), "请选择群工作区");
    const human = actor === null;
    const isFull = !human && actor?.access === "full";
    if (!human) {
      check(
        actor?.id && ["full", "propose", "read"].includes(actor.access),
        "无文件权限",
      );
      check(
        ["files.list", "files.read"].includes(action) ||
          (action === "files.propose" &&
            ["propose", "full"].includes(actor.access)) ||
          (["files.write", "files.delete"].includes(action) && isFull),
        "无操作权限",
      );
    }
    if (action === "files.history") {
      return db
        .prepare(
          `SELECT id,root,path,author,note,created,state,decided,
        prev IS NULL AS added,next IS NULL AS removed FROM file_changes WHERE room=?
        ORDER BY state='pending' DESC,created DESC,rowid DESC LIMIT 200 OFFSET ?`,
        )
        .all(room.id, Number.isSafeInteger(p.offset) ? p.offset : 0);
    }
    const direct = [
      "files.list",
      "files.read",
      "files.propose",
      "files.write",
      "files.delete",
    ].includes(action);
    const item = direct
      ? null
      : db
          .prepare("SELECT * FROM file_changes WHERE room=? AND id=?")
          .get(room.id, p.id);
    check(direct || item, "找不到该群的变更记录");
    if (action === "files.diff") {
      const { prev, next, ...meta } = item;
      const changes = diffLines(prev ?? "", next ?? "", {
        timeout: 80,
        maxEditLength: 1500,
      }) ?? [
        { removed: true, value: prev ?? "" },
        { added: true, value: next ?? "" },
      ];
      return { ...meta, added: prev === null, removed: next === null, changes };
    }
    if (action === "files.reject") {
      check(item.state === "pending", "提案已处理");
      update.run("rejected", Date.now(), item.id);
      return { id: item.id };
    }
    const idx = item ? room.roots.indexOf(item.root) : (p.root ?? 0);
    check(
      Number.isInteger(idx) && typeof room.roots[idx] === "string",
      "请先绑定工作区或恢复原目录绑定",
    );
    const root = room.roots[idx];
    check(
      path.isAbsolute(root) &&
        path.parse(root).root !== path.resolve(root) &&
        !root
          .split(/[\\/]/)
          .some((component) => component === ".." || component === ".") &&
        (process.platform !== "win32" || /^[A-Z]:[\\/]/i.test(root)),
      "请选择本地项目目录",
    );
    const start = path.parse(root).root;
    let dir = start;
    for (const component of parts(path.relative(start, root))) {
      dir = path.join(dir, component);
      check(inspect(dir)?.isDirectory(), "工作目录无效");
    }
    const scope = parts(actor?.workdir ?? "");
    const names = parts(
      item?.path ??
        (action === "files.list" && !p.path ? scope.join("/") : p.path),
    );
    const rel = names.join("/");
    const file = path.join(root, ...names);
    check(
      inside(root, file) &&
        inside(path.join(root, ...scope), file) &&
        !inside(dataDir, file),
      "超出授权目录",
    );
    const parents = names.slice(0, -1);
    const walk = (create) => {
      let d = root;
      for (const n of parents) {
        d = path.join(d, n);
        const st = inspect(d);
        if (!st && !create) break;
        if (!st) fs.mkdirSync(d);
        check(inspect(d)?.isDirectory(), "父路径不是目录");
      }
    };
    walk(false);
    if (action === "files.list") {
      check(inspect(file)?.isDirectory(), "目录不存在");
      const entries = [];
      const stream = fs.opendirSync(file);
      try {
        for (let ent; (ent = stream.readSync()) && entries.length <= 500;) {
          const child = path.join(file, ent.name);
          if (!legal(ent.name) || inside(dataDir, child)) continue;
          try {
            const stat = inspect(child);
            if (stat) entries.push({ name: ent.name, dir: stat.isDirectory() });
          } catch {
            /* inaccessible entries are not listed */
          }
        }
      } finally {
        stream.closeSync();
      }
      return {
        path: rel,
        entries: entries
          .slice(0, 500)
          .sort(
            (a, b) =>
              Number(b.dir) - Number(a.dir) || a.name.localeCompare(b.name),
          ),
        truncated: entries.length > 500,
      };
    }
    check(names.length > scope.length, "请选择文件");
    const maxSize = isFull || human ? fullLimit : limit;
    const prev = snapshot(file, maxSize);
    if (action === "files.read") {
      check(prev !== null, "文件不存在");
      return { content: prev, hash: hash(prev) };
    }
    const propose = (next, note, initialState = "pending") => {
      check(prev !== next, "文件内容未变化");
      const id = randomUUID();
      db.prepare(
        "INSERT INTO file_changes VALUES(?,?,?,?,?,?,?, ?,?,?,NULL)",
      ).run(
        id,
        room.id,
        root,
        rel,
        actor?.id ?? null,
        String(note ?? "").slice(0, 400),
        Date.now(),
        initialState,
        prev,
        next,
      );
      return { id };
    };
    const commitWrite = (id, expectedPrev, nextValue) => {
      const conflict = () => {
        update.run("conflict", Date.now(), id);
        throw Error("文件版本冲突，未覆盖。请重新读取并提交");
      };
      if (prev !== expectedPrev) conflict();
      update.run("writing", Date.now(), id);
      let temp;
      try {
        walk(true);
        if (nextValue !== null) {
          const candidate = path.join(
            path.dirname(file),
            ".parliament-" + randomUUID() + ".tmp",
          );
          const fd = fs.openSync(candidate, "wx");
          temp = candidate;
          try {
            fs.writeFileSync(fd, nextValue);
            fs.fsyncSync(fd);
          } finally {
            fs.closeSync(fd);
          }
        }
        if (snapshot(file, maxSize) !== prev) conflict();
        if (nextValue === null) fs.unlinkSync(file);
        else if (prev === null) fs.linkSync(temp, file);
        else {
          fs.renameSync(temp, file);
          temp = undefined;
        }
        update.run("applied", Date.now(), id);
        return { id, path: rel, hash: hash(nextValue) };
      } catch (err) {
        db.prepare(
          "UPDATE file_changes SET state='interrupted' WHERE id=? AND state='writing'",
        ).run(id);
        throw err;
      } finally {
        if (temp) fs.unlinkSync(temp);
      }
    };
    if (action === "files.propose") {
      check(
        typeof p.content === "string" &&
          p.content.isWellFormed() &&
          !p.content.includes("\0") &&
          Buffer.byteLength(p.content) <= limit,
        "只允许 256 KiB 以内的 UTF-8 文本",
      );
      check(hash(prev) === p.base, "文件版本冲突，请重新读取");
      return propose(p.content, p.note);
    }
    if (action === "files.write") {
      check(
        typeof p.content === "string" &&
          p.content.isWellFormed() &&
          !p.content.includes("\0") &&
          Buffer.byteLength(p.content) <= maxSize,
        "只允许 2 MiB 以内的 UTF-8 文本",
      );
      if (p.base !== undefined)
        check(hash(prev) === p.base, "文件版本冲突，请重新读取");
      if (prev === p.content)
        return { id: null, path: rel, hash: hash(prev), unchanged: true };
      const { id } = propose(p.content, p.note || "完全权限直接写入");
      return commitWrite(id, prev, p.content);
    }
    if (action === "files.delete") {
      check(prev !== null, "文件不存在");
      if (p.base !== undefined)
        check(hash(prev) === p.base, "文件版本冲突，请重新读取");
      const { id } = propose(null, p.note || "完全权限直接删除");
      return commitWrite(id, prev, null);
    }
    if (action === "files.restore") {
      check(["applied", "interrupted"].includes(item.state), "无法恢复该版本");
      return propose(
        p.side === "after" ? item.next : item.prev,
        "恢复至 " + item.id + " " + (p.side === "after" ? "之后" : "之前"),
      );
    }
    check(
      action === "files.approve" && item.state === "pending",
      "操作无效或提案已处理",
    );
    return commitWrite(item.id, item.prev, item.next);
  }
  return (action, p, room, actor) => {
    try {
      return dispatch(action, p, room, actor);
    } catch (error) {
      if (error.code) throw Error("文件操作失败（" + error.code + "）");
      throw error;
    }
  };
}
