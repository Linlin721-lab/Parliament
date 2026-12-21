import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
const fingerprint = (s) => createHash("sha256").update(s).digest("hex");
function profiles() {
  const location = process.env.CAM_REAL_ROOT || process.env.LOCALAPPDATA;
  const config = JSON.parse(
    fs.readFileSync(
      path.join(location, "Codex Account Manager", "config.json"),
      "utf8",
    ),
  );
  return config.profiles.filter(
    (p) =>
      ["official-default", "isolated"].includes(p.mode) && p.homePath && p.id,
  );
}
function read(p) {
  const file = path.join(p.homePath, "auth.json");
  const { tokens: t, last_refresh } = JSON.parse(fs.readFileSync(file, "utf8"));
  const claims = JSON.parse(
    Buffer.from(t.access_token.split(".")[1], "base64url"),
  );
  if (!t.account_id || !claims.sub || !t.id_token || !claims.exp) throw Error();
  return {
    binding: fingerprint([p.id, t.account_id, claims.sub].join("|")),
    identity: fingerprint(t.account_id + "|" + claims.sub),
    expires: claims.exp,
    auth: {
      last_refresh,
      auth_mode: "chatgpt",
      tokens: {
        access_token: t.access_token,
        id_token: t.id_token,
        account_id: t.account_id,
        refresh_token: "",
      },
    },
  };
}
export function discover() {
  try {
    return profiles()
      .slice(0, 2)
      .map((p) => {
        const { binding, identity } = read(p);
        return {
          binding,
          identity,
          name: p.mode === "official-default" ? "Codex · 默认" : "Codex · 独立",
        };
      });
  } catch {
    throw Error("无法读取 CAM 的两个登录档案，请在 CAM 核对登录状态");
  }
}
export async function cleanCamTemp(root, age = 3600000) {
  root = path.resolve(root);
  if (
    !/^[A-BD-Z]:\\(?:.*\\)?ParliamentPreviewData\\(?:probe|accounts)\\[a-z0-9-]+$/i.test(root) ||
    !fs.existsSync(root) ||
    fs.realpathSync.native(root).toLowerCase() !== root.toLowerCase()
  )
    return;
  for (const name of fs.readdirSync(root)) {
    if (!/^cam-[a-z0-9]{6}$/i.test(name)) continue;
    const home = path.join(root, name);
    if (
      fs.realpathSync.native(home).toLowerCase() !== home.toLowerCase() ||
      Date.now() - fs.statSync(home).birthtimeMs < age
    )
      continue;
    await dispose(home);
  }
}
async function dispose(home) {
  await fs.promises.rm(path.join(home, "auth.json"), { force: true });
  await fs.promises
    .rm(home, { recursive: true, force: true, maxRetries: 8, retryDelay: 200 })
    .catch(() => {});
}
export async function withCam(opts, fn) {
  if (!opts.account.cam) return fn(opts);
  let record;
  try {
    record = profiles()
      .slice(0, 2)
      .map(read)
      .find((v) => v.binding === opts.account.cam);
  } catch {}
  if (!record) throw Error("CAM 账号已变更或不可用，请重新绑定");
  if (record.expires < Date.now() / 1000 + 60)
    throw Error("请在原 Codex 更新登录后重新检测");
  const root = path.resolve(opts.home);
  if (!/^[A-BD-Z]:\\/i.test(root)) throw Error("CAM 临时目录必须在非系统盘");
  fs.mkdirSync(root, { recursive: true });
  if (fs.realpathSync.native(root).toLowerCase() !== root.toLowerCase())
    throw Error("不允许目录重定向");
  const home = fs.mkdtempSync(path.join(root, "cam-"));
  try {
    fs.writeFileSync(
      path.join(home, "auth.json"),
      JSON.stringify(record.auth),
      { flag: "wx" },
    );
    return await fn({ ...opts, home });
  } finally {
    await dispose(home);
  }
}
