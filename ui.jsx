import { avatarQuota } from "./quota.mjs";
import { localPath, isHandoff } from "./path-text.mjs";
import {
  parseOrder,
  parseRootCommand,
  parsePackCommand,
  parseVerifyCommand,
  formatHarnessPrompt,
  formatReworkPrompt,
} from "./orders.mjs";
import { supportsVision } from "./pricing.mjs";
import { tuning } from "./tuning.mjs";
import React, {
  useState as use,
  useEffect as effect,
  useRef as ref,
} from "react";
import { createRoot } from "react-dom/client";
import * as Icons from "lucide-react";
import Markdown from "react-markdown";
import math from "remark-math";
import gfm from "remark-gfm";
import katex from "rehype-katex";
import highlight from "rehype-highlight";
import "katex/dist/katex.min.css";
import "highlight.js/styles/github.css";
import { pinyin } from "pinyin-pro";
import QR from "qrcode";
import Accounts, { ModelField, Effort } from "./Accounts";
import Files from "./Files";
import Board from "./Board";
import Usage from "./Usage";
import { ContextMenu, CodeBlock, ImageModal } from "./ContextMenu";
import {
  QueueTray,
  SelectionQuote,
  MessageRail,
  MemoryPanel,
} from "./PlanTools";
import { VerifyModal } from "./VerifyModal";
import "./style.css";
const modes = [
  "点名模式",
  "自由讨论",
  "会议模式",
  "辩论模式",
  "工作模式",
  "主持人模式",
  "静默模式",
];
const { desk } = window;
const I = ({ n, s = 18 }) => {
  const C = Icons[n];
  return C ? <C size={s} strokeWidth={1.8} /> : null;
};
function Btn({ n, t, fn, children, cls = "", s }) {
  return (
    <button
      className={cls}
      onClick={fn}
      title={t}
      aria-label={children ? undefined : t}
    >
      <I n={n} s={s} />
      {children}
    </button>
  );
}
const date = (t) =>
  t
    ? new Date(t).toLocaleString("zh-CN", {
        month: "numeric",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "";
const initials = (p) =>
  Array.from(p?.name || "?")
    .slice(0, 1)
    .join("");
function MemberAvatar({p,accounts,room,override,...props}) {
  const account = accounts.find(a=>a.id===p?.account);
  const avatar = <Avatar p={p} {...props} />;
  if (!account || !["codex","antigravity"].includes(account.provider)) return avatar;
  const model = tuning(account,override,room?.overrides?.[p.id],p,account).model;
  const q = avatarQuota(account,model);
  if(!q) return avatar;
  const size = props.size || 38;
  const r = size/2;
  return <span className="quotaAvatar" title={q.title} aria-label={p.name+" "+q.title}>
    {avatar}
    <svg aria-hidden="true" width={size+12} height={size+12}>
      {q.windows.map((w,i) => {
        if(!w) return null;
        const circle = {cx:r+6,cy:r+6,r:r+(i?2:4.8),pathLength:100};
        return <g key={i} className={w.low?"quotaLow":i?"quotaInner":"quotaOuter"}>
          <circle {...circle} opacity={w.value===0?0.88:0.22} strokeDasharray={w.value===0?"2 2":undefined}/>
          {w.value>0 && <circle {...circle} strokeDasharray={[w.value,100-w.value].join(" ")} />}
        </g>;
      })}
    </svg>
  </span>;
}
function Avatar({
  p,
  size = 38,
  fn,
  onDoubleClick,
  onContextMenu,
  title,
  group = false,
}) {
  const hue = [219, 165, 28, 247, 345, 190][(p?.id?.charCodeAt(1) || 0) % 6];
  return (
    <span
      onClick={fn}
      onDoubleClick={onDoubleClick}
      onContextMenu={onContextMenu}
      title={title}
      className="av"
      style={{
        width: size,
        height: size,
        fontSize: size * 0.43,
        background: "hsl(" + hue + " 64% 53%)",
        cursor: fn ? "pointer" : "inherit",
      }}
    >
      {p?.avatar ? (
        <img src={p.avatar} />
      ) : group ? (
        <I n="Users" s={size * 0.55} />
      ) : (
        initials(p)
      )}
    </span>
  );
}
function download(name, body) {
  return desk.call("export", {
    name,
    body: body.includes(";base64,")
      ? body.split(";base64,")[1]
      : btoa(unescape(body.slice(body.indexOf(",") + 1))),
  });
}
const save = (name, text) =>
  download(name, "data:text/plain;charset=utf-8," + encodeURIComponent(text));
const load = (file) =>
  new Promise((ok, no) => {
    const f = new FileReader();
    f.onload = () => ok(f.result);
    f.onerror = no;
    f.readAsDataURL(file);
  });
function AvatarEdit({ v, set }) {
  const [img, image] = use(),
    [scale, zoom] = use(1),
    [x, X] = use(50),
    [y, Y] = use(50),
    c = ref();
  effect(() => {
    if (img) {
      const k = (240 / Math.min(img.width, img.height)) * scale,
        w = img.width * k,
        h = img.height * k;
      const g = c.current.getContext("2d");
      g.clearRect(0, 0, 240, 240);
      g.drawImage(img, ((240 - w) * x) / 100, ((240 - h) * y) / 100, w, h);
    }
  }, [img, x, y, scale]);
  return (
    <div className="row">
      <Avatar p={v} size={56} />
      <label className="link">
        上传头像
        <input
          hidden
          type="file"
          accept="image/*"
          onChange={async (e) => {
            const f = e.target.files[0];
            if (!f) return;
            const i = new Image();
            i.onload = () => image(i);
            i.src = await load(f);
          }}
        />
      </label>
      <button onClick={() => set("avatar", "")}>恢复默认</button>
      {img && (
        <>
          <canvas
            ref={c}
            width="240"
            height="240"
            style={{ width: 106, borderRadius: "50%" }}
          />
          <div>
            {[
              [scale, zoom, 1, 4],
              [x, X, 0, 100],
              [y, Y, 0, 100],
            ].map(([v, f, min, max], i) => (
              <input
                key={i}
                type="range"
                min={min}
                max={max}
                step=".05"
                value={v}
                onChange={(e) => f(+e.target.value)}
              />
            ))}
          </div>
          <button
            onClick={() => {
              set("avatar", c.current.toDataURL());
              image(null);
            }}
          >
            应用裁剪
          </button>
        </>
      )}
    </div>
  );
}
function Tuning({
  people,
  accounts,
  values = {},
  change,
  base = {},
  once = false,
}) {
  if (!people.length) return null;
  return (
    <div className="wide tuning">
      <small>
        {once
          ? "仅本条指令 · 空白沿用群设置"
          : "本群模型与推理强度 · 空白沿用成员设置"}
      </small>
      {people.map((p) => {
        const a = accounts.find((a) => a.id === p.account),
          v = values[p.id] || {},
          b = base[p.id] || {};
        const edit = (k, val) =>
          change({ ...values, [p.id]: { ...v, [k]: val.trim() } });
        return (
          <div key={p.id} className="row" style={{ marginTop: 5 }}>
            <span className="cut" style={{ width: "22%" }} title={p.handle}>
              {p.name} · {p.handle}
            </span>
            <ModelField
              account={a}
              className="grow"
              aria-label={p.handle + " 模型"}
              value={v.model || ""}
              onChange={(e) => edit("model", e.target.value)}
              placeholder={tuning(a, b, p, a).name || "默认模型"}
            />
            {a?.provider!=="geminiWeb" && <Effort
              account={a}
              layer={v}
              parents={[b, p, a]}
              aria-label={p.handle + " 强度"}
              onChange={(e) => edit("effort", e.target.value)}
            />}
          </div>
        );
      })}
    </div>
  );
}
function Edit({ type, data, state, room, call, close, go, open, say }) {
  const [v, V] = use(data),
    set = (k, u) => V((o) => ({ ...o, ...(k==="account" && o.account!==u && state.accounts.some(a=>a.provider==="geminiWeb" && [o.account,u].includes(a.id)) ? {model:"",effort:""}:{}), [k]: u })),
    group = type === "room",
    me = v.id === "me";
  function field(k, t, opts, wide = false) {
    const props = {
      value: v[k] ?? "",
      onChange: (e) => set(k, e.target.value),
    };
    return (
      <label key={k} className={wide ? "wide" : ""}>
        {t}
        {k === "effort" ? (
          <Effort
            account={state.accounts.find((a) => a.id === v.account)}
            layer={v}
            parents={[state.accounts.find((a) => a.id === v.account)]}
            {...props}
          />
        ) : k === "model" ? (
          <ModelField
            key={v.account}
            account={state.accounts.find((a) => a.id === v.account)}
            {...props}
            placeholder="继承账号设置"
          />
        ) : Array.isArray(opts) ? (
          <select {...props}>
            {opts.map((a) =>
              Array.isArray(a) ? (
                <option key={a[0]} value={a[0]}>
                  {a[1]}
                </option>
              ) : (
                <option key={a}>{a}</option>
              ),
            )}
          </select>
        ) : opts === "area" ? (
          <textarea rows={3} {...props} />
        ) : (
          <input type={opts || "text"} {...props} />
        )}
      </label>
    );
  }
  const check = (k, t) => (
    <label>
      <input
        type="checkbox"
        checked={!!v[k]}
        onChange={(e) => set(k, e.target.checked)}
      />{" "}
      {t}
    </label>
  );
  const agents = state.members.filter((m) => m.id !== "me" && !m.deleted);
  const [saving, busy] = use(false);
  const duplicate =
    !group &&
    !v.id &&
    agents.some(
      (m) => m.name.trim() === v.name?.trim() && m.account === v.account,
    );
  const submit = async () => {
    if (saving) return;
    busy(true);
    try {
      const result = await call(type, v);
      if (!group && !v.id) {
        open("profile", result);
        say("已创建「" + result.name + "」，可在通讯录找到");
        return;
      }
      close();
      if (group) go(result);
    } catch {
      busy(false);
    }
  };
  return (
    <>
      <AvatarEdit v={v} set={set} />
      <div className="fields">
        {field("name", group ? "会话名称" : "昵称")}
        {group ? (
          <>
            {field("mode", "响应规则", modes)}
            <div className="wide">
              群成员 · 勾选顺序决定会议发言顺序
              <div className="row wrap">
                {agents.map((m) => (
                  <label key={m.id}>
                    <input
                      type="checkbox"
                      checked={v.members.includes(m.id)}
                      onChange={(e) =>
                        set(
                          "members",
                          e.target.checked
                            ? [...v.members, m.id]
                            : v.members.filter((i) => i !== m.id),
                        )
                      }
                    />
                    {m.name} · {m.handle}
                  </label>
                ))}
                {!agents.length && (
                  <span className="muted">可先创建会话，稍后邀请成员</span>
                )}
              </div>
            </div>
            <Tuning
              people={agents.filter((m) => v.members.includes(m.id))}
              accounts={state.accounts}
              values={v.overrides}
              change={(o) => set("overrides", o)}
            />
            {field("leader", "负责人 / 主持人", [
              ["", "首位成员"],
              ...agents
                .filter((m) => v.members.includes(m.id))
                .map((m) => [m.id, m.name]),
            ])}
            {field("seconds", "无进展超时（秒，空或 0 为不限）", "number")}
            {field("rounds", "最多轮数", "number")}
            {field("calls", "每条指令调用上限", "number")}
            {field("budget", "估算预算（元，空为不限，结算后停止）", "number")}
            <div className="row wrap">
              {check("chain", "允许互相唤醒")}
              {check("quiet", "免打扰")}
              {check("pinned", "置顶")}
            </div>
            {field("notice", "群公告", "area", true)}
            {field("memory", "群记忆", "area")}
            {field("project", "项目记忆", "area")}
            <div className="wide">
              共享目录
              {v.roots.map((f, i) => (
                <div className="row" key={i}>
                  {f}
                  <Btn
                    n="X"
                    t="解绑"
                    fn={() =>
                      set(
                        "roots",
                        v.roots.filter((u) => u !== f),
                      )
                    }
                  />
                </div>
              ))}
              <Btn
                n="FolderPlus"
                fn={async () => {
                  const f = await call("folder");
                  if (f) set("roots", [...new Set([...v.roots, f])]);
                }}
              >
                绑定目录
              </Btn>
            </div>
          </>
        ) : (
          <>
            {field("handle", "唯一标识（留空自动生成）")}
            {field("signature", "个性签名")}
            {!me && (
              <>
                {field("role", "职位")}
                {field("account", "账号", [
                  ["", "暂不绑定"],
                  ...state.accounts.map((a) => [a.id, a.name]),
                ])}
                {field("model", "模型（留空继承）")}
                {!state.accounts.some(a=>a.id===v.account && a.provider==="geminiWeb") && field("effort", "推理强度")}
                {field("policy", "自动回复", ["跟随群聊", "仅点名", "关闭"])}
                {field("bio", "简介", "area")}
                {field("personality", "性格", "area")}
                {field("system", "角色提示词", "area", true)}
                {field("skills", "技能说明", "area")}
                {field("access", "文件权限", [
                  ["none", "禁止"],
                  ["read", "只读（原生查项目源码）"],
                  ["propose", "读取与审批写入"],
                  ["full", "完全权限（直接读写 / 原生工具）"],
                ])}
                {v.access === "read" && (
                  <small className="wide" style={{ color: "var(--blue)" }}>
                    只读模式：Codex 与 Antigravity 可直接检索并阅读绑定项目目录中的源码核对事实，严禁修改文件或执行写命令。
                  </small>
                )}
                {v.access === "full" && (
                  <small className="wide" style={{ color: "var(--blue)" }}>
                    完全权限：API 成员可直接读写/删除群绑定目录中的文件（仍保留变更记录可撤销）；Codex
                    与 Antigravity 成员在群绑定工作区后将开放原生本地读写与命令工具，仍保护程序数据目录。
                  </small>
                )}
                {field("workdir", "工作子目录（相对路径）")}
                <div className="row wrap">
                  {check("tools", "任务工具")}
                  {check("disabled", "停用")}
                  {check("muted", "禁言")}
                </div>
              </>
            )}
            {field(
              "memory",
              me ? "用户长期偏好" : "成员长期记忆",
              "area",
              true,
            )}
          </>
        )}
      </div>
      <div className="row">
        {!group && !me && v.id && (
          <>
            <button
              onClick={() =>
                open("member", {
                  ...v,
                  id: undefined,
                  handle: "",
                  name: v.name + " 副本",
                })
              }
            >
              复制成员
            </button>
            <button
              onClick={() =>
                save(
                  v.name + ".json",
                  JSON.stringify({
                    ...v,
                    id: undefined,
                    account: "",
                    handle: "",
                  }),
                )
              }
            >
              导出
            </button>
            <button
              className="danger"
              onClick={async () => {
                if (confirm("删除成员并保留历史？")) {
                  await call("removeMember", { id: v.id });
                  close();
                }
              }}
            >
              删除
            </button>
          </>
        )}
        <span className="grow" />
        <button onClick={close}>取消</button>
        {duplicate && <small>同一账号已有同名成员，可在通讯录查看</small>}
        <button className="primary" disabled={saving} onClick={submit}>
          {saving ? "保存中…" : duplicate ? "仍要创建" : "保存"}
        </button>
      </div>
    </>
  );
}
function formatGB(bytes) {
  if (!Number.isFinite(bytes)) return "";
  const gb = bytes / 1024 ** 3;
  return gb >= 100 ? gb.toFixed(0) + " GB" : gb.toFixed(1) + " GB";
}
function Steps({ steps, live = false }) {
  if (!steps?.length) return null;
  const active = steps.filter((s) => s.state === "running").at(-1);
  return (
    <details className="stepsBox" open={live}>
      <summary>
        {live
          ? "实时执行进度 · " +
            (active?.title || "处理中") +
            "（" +
            steps.length +
            " 步）"
          : "执行轨迹 · 共 " + steps.length + " 步"}
      </summary>
      <div className="stepList">
        {steps.map((s, idx) => (
          <div className="stepItem" key={s.id || idx}>
            <span className={"stepDot " + (s.state || "running")} />
            <div className="grow">
              <b>{s.title}</b>
              {s.detail && <div className="stepDetail">{s.detail}</div>}
            </div>
          </div>
        ))}
      </div>
    </details>
  );
}
function Settings({ call, room, state, say }) {
  const [info, setInfo] = use(null);
  const [appInfo, setAppInfo] = use(null);
  const [moving, setMoving] = use(false);
  const [target, setTarget] = use("");
  const [mode, setMode] = use("copy");
  const [busy, setBusy] = use(false);
  effect(() => {
    call("appInfo").then(setAppInfo).catch(() => {});
    call("storageInfo")
      .then((v) => {
        setInfo(v);
        const otherNonSys = (v.drives || [])
          .filter(
            (d) =>
              !d.isSystem &&
              !v.dir.toLowerCase().startsWith(d.root.toLowerCase()),
          )
          .sort((a, b) => b.freeBytes - a.freeBytes)[0];
        const rec =
          otherNonSys ||
          v.drives?.find((d) => d.recommended) ||
          v.drives?.[0];
        if (rec) setTarget(rec.root);
      })
      .catch(() => {});
  }, []);
  const [auto, A] = use(false),
    [remote, R] = use(null),
    [qr, Q] = use(""),
    [backup, B] = use("");
  effect(() => {
    call("auto").then(A);
    call("remote").then(R);
  }, []);
  effect(() => {
    if (remote) {
      QR.toDataURL(remote.url).then(Q);
      const t = setInterval(
        () =>
          call("remote").then((v) => {
            if (!v) R(null);
          }),
        15000,
      );
      return () => clearInterval(t);
    }
  }, [remote]);
  const folder = info?.dir || "";
  const switchNow = async () => {
    if (!target.trim() || busy) return;
    if (
      !confirm(
        (mode === "copy"
          ? "将复制当前聊天记录、账号与备份到新目录，保留原目录作为备份，并立即重启应用。是否继续？"
          : "将切换到新的空白数据目录并立即重启应用（原目录完整保留）。是否继续？") +
          "\n目标父目录：" +
          target.trim(),
      )
    )
      return;
    setBusy(true);
    try {
      await call("switchStorage", { parent: target.trim(), mode });
      say("已切换数据目录，正在重启…");
    } catch {
      setBusy(false);
    }
  };
  return (
    <>
      {appInfo && (
        <div className="versionBox row wrap">
          <div className="grow">
            <div className="row" style={{ gap: 8 }}>
              <b>{appInfo.productName}</b>
              <span className="verBadge">v{appInfo.version}</span>
              <small className="muted">
                {appInfo.packaged ? "安装版" : "源码运行"}
              </small>
            </div>
            <small className="muted">
              Electron {appInfo.electron} · Node {appInfo.node} · {appInfo.platform} {appInfo.arch}
            </small>
          </div>
          <button
            type="button"
            onClick={() =>
              call("openExternal", {
                url: appInfo.repoUrl + "/releases",
              }).catch(() => {})
            }
          >
            查看 Releases
          </button>
        </div>
      )}
      <h3>桌面端</h3>
      <label>
        <input
          type="checkbox"
          checked={auto}
          onChange={(e) => call("auto", { value: e.target.checked }).then(A)}
        />{" "}
        登录 Windows 时启动
      </label>
      <div className="storageBox">
        <div className="row wrap">
          <span className="grow">
            <b>数据存储位置</b> · {folder || "读取中…"}
          </span>
          {folder && (
            <button
              type="button"
              onClick={() => call("openPath", { path: folder }).catch(() => {})}
            >
              打开文件夹
            </button>
          )}
          <button
            disabled={info?.override}
            title={
              info?.override
                ? "当前由 PARLIAMENT_STORAGE_ROOT 环境变量临时指定"
                : "将聊天记录与数据存放到其他磁盘"
            }
            onClick={() => setMoving(!moving)}
          >
            {moving ? "收起" : "更改位置到其他磁盘"}
          </button>
        </div>
        <small className="muted">
          关闭或最小化窗口后继续在托盘运行。聊天记录、账号、缓存与日志均保存在上述目录中。
          {info?.override ? "（当前受环境变量临时覆盖）" : ""}
        </small>
        {moving && info && (
          <>
            <div className="driveChips">
              {(info.drives || []).map((d) => (
                <button
                  key={d.root}
                  type="button"
                  className={
                    "driveChip" +
                    (target.toLowerCase().startsWith(d.root.toLowerCase())
                      ? " selected"
                      : "")
                  }
                  onClick={() => setTarget(d.root)}
                >
                  {d.letter} 盘 · 可用 {formatGB(d.freeBytes)}
                  {d.recommended ? "（推荐）" : ""}
                </button>
              ))}
            </div>
            <div className="row">
              <input
                className="grow"
                value={target}
                onChange={(e) => setTarget(e.target.value)}
                placeholder="例如 D:\ 或 E:\Parliament"
              />
              <button
                type="button"
                onClick={async () => {
                  const p = await call("pickStorageParent", {
                    defaultPath: target,
                  });
                  if (p) setTarget(p);
                }}
              >
                浏览…
              </button>
            </div>
            <div className="row wrap">
              <label>
                <input
                  type="radio"
                  name="storageMode"
                  checked={mode === "copy"}
                  onChange={() => setMode("copy")}
                />{" "}
                复制当前聊天记录与账号到新盘（原目录保留作备份）
              </label>
              <label>
                <input
                  type="radio"
                  name="storageMode"
                  checked={mode === "fresh"}
                  onChange={() => setMode("fresh")}
                />{" "}
                仅切换到新位置（使用空白或已有数据，原目录保留）
              </label>
            </div>
            <div className="row">
              <small className="grow muted">
                目标专用目录：
                {target
                  ? target.replace(/[\\/]+$/, "") + "\\" + info.folderName
                  : "未选择"}
              </small>
              <button
                className="primary"
                disabled={busy || !target.trim()}
                onClick={switchNow}
              >
                {busy ? "正在迁移并重启…" : "确认切换并重启"}
              </button>
            </div>
          </>
        )}
      </div>
      <div className="row">
        <button onClick={() => call("backup").then(B)}>备份数据库</button>
        <button onClick={() => call("restore")}>恢复快照</button>
        {backup}
      </div>
      <h3>
        手机控制 ·{" "}
        {state.rooms.find((r) => r.id === remote?.room)?.name || room.name}
      </h3>
      <p>
        仅为可信局域网开启。配对码 3 分钟有效，服务 30
        分钟后关闭。配对后可阅读本群消息、发言、暂停、停止及审批文件。请先核对证书指纹，再输入配对码。
      </p>
      {remote && (
        <div className="row">
          <img src={qr} />
          <div style={{ overflowWrap: "anywhere" }}>
            {remote.url}
            <h3>{remote.code}</h3>
            {remote.fingerprint}
          </div>
        </div>
      )}
      <button
        className={remote ? "danger" : "primary"}
        onClick={() =>
          call("remote", { roomId: room.id, enable: !remote }).then(R)
        }
      >
        {remote ? "关闭远程访问" : "开启本群配对"}
      </button>
    </>
  );
}

function App() {
  const [state, S] = use(),
    [rid, R] = use(),
    [limit, L] = use(100),
    [modal, M] = use(),
    [toast, T] = use(""),
    [query, Q] = use(""),
    [filter, F] = use("全部"),
    [side, P] = use(window.innerWidth <= 1120 ? "" : "成员"),
    [dark, D] = use(localStorage.dark === "true"),
    [revision, B] = use(0),
    [ctx, setCtx] = use(null),
    [previewImg, setPreviewImg] = use(null),
    [appVer, setAppVer] = use("");
  effect(() => {
    desk.call("appInfo").then((v) => v?.version && setAppVer(v.version)).catch(() => {});
  }, []);
  const time = ref(),
    latest = ref(0),
    search = ref(),
    mentionBridge = ref(null),
    annotateBridge = ref(null);
  const showMenu = (e, items) => {
    const clean = items.filter(Boolean);
    if (!clean.length) return;
    e.preventDefault();
    e.stopPropagation();
    setCtx({ x: e.clientX, y: e.clientY, items: clean });
  };
  const say = (t) => {
    T(t);
    clearTimeout(time.current);
    time.current = setTimeout(() => T(""), 4000);
  };
  const call = ref(async (action, p) => {
    try {
      return await desk.call(action, p);
    } catch (e) {
      say(e.message.split("Error: ").at(-1));
      throw e;
    }
  }).current;
  const update = ref();
  update.current = async () => {
    const n = ++latest.current;
    const v = await call("state", { roomId: rid, limit });
    if (n === latest.current) {
      S(v);
      if (!rid) R(v.rooms[0].id);
      B(n);
    }
  };
  const go = (id) => {
    R(id);
    L(100);
    M(null);
    Q("");
  };
  const open = (type, data) => M({ type, data }),
    close = () => M(null);
  effect(() => {
    desk.onRoom(go);
    desk.changed(async (kind) => {
      if (kind === "active") {
        const active = await call("active");
        S((prev) => (prev ? { ...prev, active } : prev));
      } else update.current();
    });
    window.onkeydown = (e) => {
      if (e.key === "Escape") close();
      if (e.ctrlKey && e.key === "k") {
        e.preventDefault();
        search.current?.focus();
      }
    };
  }, []);
  effect(() => {
    update.current();
  }, [rid, limit]);
  const room = state?.rooms.find((r) => r.id === rid);
  effect(() => {
    const markRead = () => {
      if (room?.unread && document.hasFocus() && !document.hidden)
        call("read", { roomId: rid });
    };
    markRead();
    window.addEventListener("focus", markRead);
    document.addEventListener("visibilitychange", markRead);
    return () => {
      window.removeEventListener("focus", markRead);
      document.removeEventListener("visibilitychange", markRead);
    };
  }, [rid, room?.unread]);
  if (!room) return null;
  const { rooms, members, accounts, active, tasks, logs } = state;
  const who = (id) =>
      id === "system"
        ? { id: "system", name: "议会助手", deleted: true }
        : members.find((m) => m.id === id),
    me = who("me"),
    agents = members.filter((m) => !m.deleted && m.id !== "me");
  const group = [me, ...room.members.map(who).filter(Boolean)];
  const create = () =>
    open("room", {
      members: [],
      roots: [],
      mode: "点名模式",
      calls: 6,
      seconds: 0,
      rounds: 3,
      chain: true,
    });
  const edit = (p) => open("member", p || { access: "none" });
  const invite = () => open("room", room);
  const dm = async (p) =>
    go(
      rooms.find((r) => r.dm && r.members[0] === p.id)?.id ||
        (await call("room", {
          dm: true,
          members: [p.id],
          name: p.name,
          mode: "点名模式",
        })),
    );
  const label = (r) => (r.dm ? who(r.members[0])?.name || r.name : r.name);
  const profile = (p) => p && !p.deleted && open("profile", p);
  const status = (p) =>
    active.find((x) => x.id === p.id)?.status ||
    (p.disabled
      ? "已停用"
      : p.muted
        ? "禁言"
        : !p.account
          ? "未绑定账号"
          : accounts.find((a) => a.id === p.account)?.check?.ok
            ? "空闲"
            : accounts.find((a) => a.id === p.account)?.check
              ? "检测失败"
              : "未检测");
  const accessLabels = [
    ["none", "禁止"],
    ["read", "只读"],
    ["propose", "审批写"],
    ["full", "完全权限"],
  ];
  const changeAccess = async (p, next) => {
    try {
      await call("setAccess", { id: p.id, access: next });
      if (next === "full" && !room.roots?.length)
        say("已赋予「" + p.name + "」完全权限，可点「绑目录」或发 /bind 绑定工作区");
      else
        say(
          "已将「" +
            p.name +
            "」权限设为" +
            (accessLabels.find((a) => a[0] === next)?.[1] || next),
        );
    } catch {}
  };
  const exportRoom = async (targetRoom) => {
    const res = await call("state", { roomId: targetRoom.id, limit: 1000000 });
    const text = res.messages
      .map(
        (v) =>
          "### " +
          who(v.author)?.name +
          " · " +
          date(v.time) +
          "\n\n" +
          (v.display || v.text).replace(
            /@\[([a-z0-9-]+)\]/gi,
            (_, id) => "@" + (id === "all" ? "所有人" : who(id)?.name || id),
          ),
      )
      .join("\n\n");
    await save(label(targetRoom) + ".md", text);
  };
  const roomMenu = (e, r) =>
    showMenu(e, [
      {
        label: r.pinned ? "取消置顶" : "置顶会话",
        fn: () => call("room", { ...r, pinned: !r.pinned }),
      },
      {
        label: r.quiet ? "取消免打扰" : "设为免打扰",
        fn: () => call("room", { ...r, quiet: !r.quiet }),
      },
      r.unread > 0 && {
        label: "标为已读",
        fn: () => call("read", { roomId: r.id }),
      },
      {
        label: r.paused ? "恢复自动交流" : "暂停自动交流",
        fn: () => call("pause", { roomId: r.id, paused: !r.paused }),
      },
      { sep: true },
      { label: "会话设置", fn: () => open("room", r) },
      { label: "导出聊天记录", fn: () => exportRoom(r) },
      { sep: true },
      {
        label: "清空聊天记录",
        danger: true,
        fn: async () => {
          if (!confirm(`确定清空「${label(r)}」的全部聊天记录？成员与会话设置将保留。`))
            return;
          await call("clearRoom", { roomId: r.id });
          say("已清空「" + label(r) + "」聊天记录");
        },
      },
      {
        label: "删除会话",
        danger: true,
        fn: async () => {
          if (!confirm(`确定删除会话「${label(r)}」？聊天记录、任务和变更记录将一并移除。`))
            return;
          const res = await call("removeRoom", { roomId: r.id });
          if (r.id === rid && res?.nextRoomId) go(res.nextRoomId);
          say("已删除会话「" + label(r) + "」");
        },
      },
    ]);
  const memberMenu = (e, p, inCurrentRoom = false) => {
    if (p === me)
      return showMenu(e, [{ label: "编辑我的资料", fn: () => edit(me) }]);
    const busyMember = active.some((x) => x.id === p.id);
    showMenu(e, [
      inCurrentRoom && {
        label: `@${p.name}`,
        fn: () => mentionBridge.current?.(p),
      },
      { label: "发起私聊", fn: () => dm(p) },
      busyMember && {
        label: "停止当前任务",
        danger: true,
        fn: () => call("stop", { id: p.id }),
      },
      { sep: true },
      { header: "本地与文件权限" },
      ...accessLabels.map(([k, t]) => ({
        label: t,
        hint: (p.access || "none") === k ? "✓" : "",
        fn: () => changeAccess(p, k),
      })),
      { sep: true },
      {
        label: p.muted ? "解除禁言" : "禁言成员",
        fn: () => call("member", { ...p, muted: !p.muted }),
      },
      {
        label: p.disabled ? "启用成员" : "停用成员",
        fn: () => call("member", { ...p, disabled: !p.disabled }),
      },
      { label: "查看资料", fn: () => profile(p) },
      { label: "编辑资料", fn: () => edit(p) },
      inCurrentRoom &&
        !room.dm && {
          label: "移出当前群",
          danger: true,
          fn: async () => {
            await call("room", {
              ...room,
              members: room.members.filter((id) => id !== p.id),
            });
            say("已将「" + p.name + "」移出当前群");
          },
        },
    ]);
  };
  const list = (items, inCurrentRoom = false) =>
    items.map((p) => (
      <div
        className="person row"
        key={p.id}
        onClick={() => profile(p)}
        onContextMenu={(e) => memberMenu(e, p, inCurrentRoom)}
      >
        <MemberAvatar p={p} size={34} accounts={accounts} room={inCurrentRoom ? room : null} />
        <div className="grow cut">
          <div className="cut">
            <b>{p.name}</b>{" "}
            <small>
              {p.role} {p.id !== "me" ? "@" + p.handle : ""}
            </small>
          </div>
          <div className="row" style={{ gap: 6, marginTop: 2 }}>
            <span className="muted cut">{p === me ? "在线" : status(p)}</span>
            {p !== me && (
              <select
                className={
                  "accessSelect " + (p.access === "full" ? "full" : "")
                }
                title="文件与本地执行权限"
                value={p.access || "none"}
                onClick={(e) => e.stopPropagation()}
                onChange={(e) => {
                  e.stopPropagation();
                  changeAccess(p, e.target.value);
                }}
              >
                {accessLabels.map(([k, t]) => (
                  <option key={k} value={k}>
                    {t}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>
        {active.some((x) => x.id === p.id) ? (
          <Btn
            t="停止成员"
            n="Square"
            cls="danger"
            fn={(e) => {
              e.stopPropagation();
              call("stop", { id: p.id });
            }}
          />
        ) : (
          p !== me && (
            <Btn
              t="发起私聊"
              n="MessageCircle"
              fn={(e) => {
                e.stopPropagation();
                dm(p);
              }}
            />
          )
        )}
      </div>
    ));
  const resize = (k, sign) => (e) => {
    const x = e.clientX,
      root = document.querySelector(".app"),
      w = e.currentTarget.parentNode.offsetWidth;
    document.onpointermove = (v) => {
      const n = Math.max(206, Math.min(400, w + sign * (v.clientX - x)));
      root.style.setProperty(k, n + "px");
      localStorage[k] = n + "px";
    };
    document.onpointerup = () => (document.onpointermove = null);
  };
  const { type, data } = modal || {},
    props = {
      state,
      room,
      call,
      open,
      close,
      go,
      say,
      who,
      profile,
      group,
      agents,
      showMenu,
      onPreview: setPreviewImg,
      mentionBridge,
      annotateBridge,
    };
  const names = {
    room: data?.id ? "会话设置" : "新建群聊",
    member: data?.id ? "编辑资料" : "创建 AI 成员",
    accounts: "账号管理",
    people: "通讯录",
    board: "任务看板",
    usage: "用量与费用",
    settings: "设置",
    profile: "个人资料",
    files: "共享文件",
    logs: "执行日志",
    forward: "转发至",
    verify: "Harness 交付独立验收",
  };
  const nav = [
    ["MessagesSquare", "消息", null],
    ["ContactRound", "通讯录", "people"],
    ["SquareCheckBig", "任务", "board"],
    ["FolderClosed", "文件", "files"],
    ["ChartNoAxesCombined", "用量", "usage"],
  ];
  return (
    <div
      className={"app " + (dark ? "dark" : "")}
      style={{
        "--left": localStorage["--left"],
        "--right": localStorage["--right"],
      }}
    >
      <nav>
        <Avatar p={me} fn={() => edit(me)} />
        {nav.map(([n, t, k]) => (
          <Btn
            key={t}
            n={n}
            s={22}
            t={t}
            cls={(type || null) === k ? "selected" : ""}
            fn={() => (k ? open(k) : close())}
          >
            {t}
          </Btn>
        ))}
        <span className="grow" />
        <Btn t="账号管理" n="KeyRound" fn={() => open("accounts")} />
        <Btn
          t="切换主题"
          n={dark ? "Sun" : "Moon"}
          fn={() => {
            localStorage.dark = !dark;
            D(!dark);
          }}
        />
        <Btn t="设置" n="Settings" fn={() => open("settings")} />
      </nav>
      <aside className="chats">
        <i className="resize" onPointerDown={resize("--left", 1)} />
        <div className="row find">
          <div className="row grow">
            <I n="Search" s={16} />
            <input
              ref={search}
              placeholder="搜索会话   Ctrl K"
              value={query}
              onChange={(e) => Q(e.target.value)}
            />
          </div>
          <Btn n="Plus" t="新建群聊" fn={create} />
        </div>
        <div className="row filters">
          {["全部", "未读", "群聊", "私聊"].map((t) => (
            <button
              key={t}
              className={filter === t ? "selected" : ""}
              onClick={() => F(t)}
            >
              {t}
            </button>
          ))}
        </div>
        <div className="scroll">
          {rooms
            .filter(
              (r) =>
                label(r).includes(query) &&
                (filter === "全部" ||
                  (filter === "未读"
                    ? r.unread
                    : filter === "私聊"
                      ? r.dm
                      : !r.dm)),
            )
            .sort(
              (a, b) =>
                +!!b.pinned - +!!a.pinned ||
                (b.updated || 0) - (a.updated || 0),
            )
            .map((r) => (
              <div
                key={r.id}
                className={"chat row " + (r.id === rid ? "selected" : "")}
                onClick={() => go(r.id)}
                onContextMenu={(e) => roomMenu(e, r)}
              >
                <MemberAvatar accounts={accounts} room={r}
                  p={r.dm ? who(r.members[0]) : r}
                  group={!r.dm}
                  size={42}
                />
                <div className="grow">
                  <div className="row">
                    <b className="grow cut">{label(r)}</b>
                    {r.pinned && <I n="Pin" s={12} />}
                    <small>{date(r.updated).slice(-5)}</small>
                  </div>
                  <div className="row">
                    <span className="grow cut">
                      {r.last?.replace(
                        /@\[([a-z0-9-]+)\]/gi,
                        (_, id) =>
                          "@" +
                          (id === "all" ? "所有人" : who(id)?.name || "成员"),
                      ) ||
                        r.notice ||
                        "暂无消息"}
                    </span>
                    {r.unread > 0 && <em>{r.unread}</em>}
                  </div>
                </div>
              </div>
            ))}
        </div>
        <div className="row brand">
          <img width="20" src="../icon.png" />
          议会 <small>Parliament{appVer ? " v" + appVer : ""}</small>
        </div>
      </aside>
      <main>
        <header className="row">
          <div className="grow">
            <h3 className="cut">
              {label(room)} <small>({group.length})</small>
            </h3>
            <span className="muted">
              {(() => {
                const inRoom = active.filter((x) => x.roomId === rid);
                const runN = inRoom.filter((x) => x.running !== false && x.status !== "排队中" && x.status !== "已暂停").length;
                const waitN = inRoom.length - runN;
                if (room.paused)
                  return runN
                    ? "自动交流已暂停 · 还有 " + runN + " 项执行中"
                    : "自动交流已暂停";
                return (
                  runN +
                  " 项执行中" +
                  (waitN > 0 ? " · " + waitN + " 项排队" : "")
                );
              })()}
            </span>
          </div>
          <select
            title="群聊模式"
            value={room.mode}
            onChange={(e) => call("room", { ...room, mode: e.target.value })}
          >
            {modes.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
          <Btn
            n={room.paused ? "Play" : "Pause"}
            t={room.paused ? "恢复自动交流" : "暂停自动交流，当前请求继续"}
            fn={() => call("pause", { roomId: rid, paused: !room.paused })}
          />
          <Btn
            n="Square"
            t="停止本群任务并取消定时安排"
            cls="danger"
            fn={() => call("stop", { roomId: rid })}
          />
          <Btn n="Ellipsis" t="会话设置" fn={invite} />
          <Btn n="PanelRight" t="侧栏" fn={() => P(side ? "" : "成员")} />
        </header>
        {room.notice && (
          <div className="notice row" onClick={invite}>
            <I n="Megaphone" />
            {room.notice}
          </div>
        )}
        {state.messages.every((v) => v.roomId === rid) && (
          <Chat
            key={rid}
            {...props}
            limit={limit}
            more={() => L(limit + 100)}
            edit={edit}
            invite={invite}
          />
        )}
      </main>
      {side && (
        <aside className="details">
          <i className="resize left" onPointerDown={resize("--right", -1)} />
          <div className="row tabs">
            {["成员", "记忆", "任务", "文件", "动态"].map((t) => (
              <button
                key={t}
                className={side === t ? "on" : ""}
                onClick={() => P(t)}
              >
                {t}
              </button>
            ))}
          </div>
          <div className="scroll detail">
            {side === "成员" ? (
              <>
                <div className="row">
                  <b className="grow">群成员 · {group.length}</b>
                  <Btn n="UserRoundPlus" t="邀请成员" fn={invite} />
                </div>
                {list(group, true)}
                <button className="outline" onClick={() => edit()}>
                  ＋ 创建 AI 成员
                </button>
              </>
            ) : side === "记忆" ? (
              <MemoryPanel
                room={room}
                members={members}
                call={call}
                say={say}
              />
            ) : side === "任务" ? (
              <>
                <button className="outline" onClick={() => open("board")}>
                  打开看板
                </button>
                {tasks.map((t) => (
                  <p key={t.id}>
                    {t.title}
                    <br />
                    <small>
                      {who(t.owner)?.name} · {t.state}
                    </small>
                  </p>
                ))}
              </>
            ) : side === "文件" ? (
              <>
                <button className="outline" onClick={() => open("files")}>
                  浏览文件与审批
                </button>
                {room.roots.map((f) => (
                  <div
                    className="rootItem"
                    key={f}
                    title={f + "（右键更多操作）"}
                    onContextMenu={(e) =>
                      showMenu(e, [
                        {
                          label: "在资源管理器中打开",
                          fn: () => call("openPath", { path: f }),
                        },
                        {
                          label: "复制目录路径",
                          fn: () =>
                            call("copy", { text: f }).then(() =>
                              say("已复制路径"),
                            ),
                        },
                        { sep: true },
                        {
                          label: "解绑此目录",
                          danger: true,
                          fn: async () => {
                            await call("unbindRoot", {
                              roomId: rid,
                              path: f,
                            });
                            say("已解绑目录");
                          },
                        },
                      ])
                    }
                  >
                    <span className="grow cut">{f}</span>
                    <Btn
                      n="FolderOpen"
                      s={15}
                      t="在资源管理器中打开"
                      fn={() => call("openPath", { path: f })}
                    />
                  </div>
                ))}
              </>
            ) : (
              logs.map((l) => (
                <p key={l.id}>
                  <small>{date(l.time)}</small>
                  <br />
                  {l.text}
                </p>
              ))
            )}
          </div>
          <div className="controls">
            <div className="row">
              <I n="Workflow" s={16} />
              自动交流
            </div>
            <p>
              每条指令最多 {room.calls} 次调用 · {room.rounds} 轮 ·{" "}
              {room.seconds > 0 ? `无进展 ${room.seconds}s 超时` : "不限时"}
            </p>
            <div className="row">
              <button
                onClick={() =>
                  call("pause", {
                    roomId: rid,
                    global: true,
                    paused: !rooms.every((r) => r.paused),
                  })
                }
              >
                {rooms.every((r) => r.paused) ? "全体恢复" : "全体暂停"}
              </button>
              <button
                className="danger"
                title="停止所有群的任务并取消定时安排"
                onClick={() => call("stop")}
              >
                全体停止
              </button>
            </div>
          </div>
        </aside>
      )}
      {modal && (
        <div
          className="veil"
          onMouseDown={(e) => e.target === e.currentTarget && close()}
        >
          <section
            className="dialog"
            style={{
              width: ["board", "usage", "files"].includes(type)
                ? 930
                : type === "profile"
                  ? 420
                  : 720,
            }}
          >
            <div className="row heading">
              <h3 className="grow">{names[type]}</h3>
              <Btn n="X" t="关闭" fn={close} />
            </div>
            <div className="content">
              {type === "accounts" ? (
                <Accounts {...props} />
              ) : type === "board" ? (
                <Board {...props} />
              ) : type === "usage" ? (
                <Usage {...props} />
              ) : type === "files" ? (
                <Files {...props} refresh={revision} />
              ) : type === "settings" ? (
                <Settings {...props} />
              ) : type === "people" ? (
                <>
                  <div className="row">
                    <button className="primary" onClick={() => edit()}>
                      创建 AI 成员
                    </button>
                    <label className="link">
                      导入成员
                      <input
                        hidden
                        type="file"
                        accept=".json"
                        onChange={async (e) => {
                          try {
                            const v = JSON.parse(
                              await e.target.files[0].text(),
                            );
                            edit({
                              ...v,
                              id: undefined,
                              avatar: v.avatar?.startsWith("data:image/")
                                ? v.avatar
                                : "",
                              account: "",
                              handle: "",
                              access: "none",
                              tools: false,
                            });
                          } catch {
                            say("成员文件无效");
                          }
                        }}
                      />
                    </label>
                  </div>
                  {list([me, ...agents])}
                </>
              ) : type === "profile" ? (
                <>
                  <Avatar p={data} size={66} />
                  <h2>{data.name}</h2>
                  <p>
                    @{data.handle} · {data.role}
                  </p>
                  <p>{data.signature}</p>
                  <p>{data.bio}</p>
                  <div className="row">
                    <button onClick={() => edit(data)}>编辑资料</button>
                    {!room.dm &&
                      data.id !== "me" &&
                      !room.members.includes(data.id) && (
                        <button
                          onClick={async () => {
                            await call("room", {
                              id: room.id,
                              members: [...room.members, data.id],
                            });
                            close();
                            say("已加入「" + room.name + "」");
                          }}
                        >
                          加入当前群
                        </button>
                      )}
                    {data.id !== "me" && (
                      <button className="primary" onClick={() => dm(data)}>
                        发消息
                      </button>
                    )}
                  </div>
                </>
              ) : type === "verify" ? (
                <VerifyModal {...props} />
              ) : type === "forward" ? (
                rooms.map((r) => (
                  <button
                    key={r.id}
                    onClick={async () => {
                      await call("send", { roomId: r.id, text: data });
                      go(r.id);
                    }}
                  >
                    {label(r)}
                  </button>
                ))
              ) : (
                <Edit
                  key={type + data?.id}
                  {...props}
                  type={type}
                  data={data}
                />
              )}
            </div>
          </section>
        </div>
      )}
      {toast && <div className="toast">{toast}</div>}
      <ContextMenu menu={ctx} close={() => setCtx(null)} />
      <ImageModal
        image={previewImg}
        close={() => setPreviewImg(null)}
        onDownload={download}
        onAnnotateSend={(payload) => annotateBridge.current?.(payload)}
      />
    </div>
  );
}

function Attachment({ file, call, onPreview, showMenu, say }) {
  const [body, show] = use();
  effect(() => {
    if (file.image) call("blob", { id: file.id }).then(show);
  }, [file.id]);
  const saveFile = async () =>
    download(file.name, body || (await call("blob", { id: file.id })));
  const preview = async () => {
    const src = body || (await call("blob", { id: file.id }));
    if (src) onPreview?.({ name: file.name, src });
  };
  return (
    <button
      style={{ maxWidth: "100%", whiteSpace: "normal", display: "block" }}
      title={file.image ? "点击查看大图，右键更多操作" : "点击保存，右键更多操作"}
      onClick={(e) => {
        e.stopPropagation();
        if (file.image) void preview();
        else void saveFile();
      }}
      onContextMenu={(e) =>
        showMenu?.(e, [
          file.image && { label: "查看大图", fn: () => void preview() },
          {
            label: file.image ? "保存图片" : "另存为…",
            fn: () => void saveFile(),
          },
          {
            label: "复制文件名",
            fn: () =>
              call("copy", { text: file.name }).then(() =>
                say?.("已复制文件名"),
              ),
          },
        ])
      }
    >
      {body && (
        <img
          style={{
            display: "block",
            maxWidth: "100%",
            maxHeight: 230,
            borderRadius: 8,
          }}
          src={body}
        />
      )}
      📎 {file.name}
      {file.shared ? " · 已分享正文" : ""}
    </button>
  );
}
function Chat({
  state,
  room,
  call,
  group,
  open,
  say,
  who,
  profile,
  agents,
  more,
  limit,
  edit,
  invite,
  showMenu,
  onPreview,
  mentionBridge,
  annotateBridge,
}) {
  const { messages, active, accounts } = state;
  const [draft, D] = use(localStorage[room.id] || ""),
    [menu, U] = use(),
    [cursor, C] = use(0),
    [reply, Y] = use(),
    [files, A] = use([]),
    [query, Q] = use(""),
    [filter, F] = use(""),
    [picked, K] = use([]),
    [mode, H] = use(false),
    [emoji, E] = use(false),
    [extra, X] = use(),
    [showBottom, setShowBottom] = use(false),
    [dismissedLog, setDismissedLog] = use(""),
    [followQueue, setFollowQueue] = use([]),
    [queuePaused, setQueuePaused] = use(false),
    [autoQueue, setAutoQueue] = use(true),
    [selPop, setSelPop] = use(null),
    [flashId, setFlashId] = use(""),
    [savedPlan, setSavedPlan] = use(null);
  const input = ref(),
    scroll = ref(),
    picker = ref(),
    atBottom = ref(true),
    wasBusy = ref(false),
    sendingQueue = ref(false);
  const invoke = (action, p) => call(action, { roomId: room.id, ...p });
  const roomBusy = active.some((x) => x.roomId === room.id);
  const drafts = active.filter(
    (x) =>
      x.roomId === room.id &&
      (x.draft || x.steps?.length || x.running === true),
  );
  const [dataDir, setDataDir] = use("");
  effect(() => {
    call("dataPath").then(setDataDir).catch(() => {});
  }, []);
  const pretty = (s) =>
    s.replace(
      /@\[([a-z0-9-]+)\]/gi,
      (_, id) => "@" + (id === "all" ? "所有人" : who(id)?.name || id),
    );
  effect(() => {
    if (menu)
      document
        .querySelector(".choices .selected")
        ?.scrollIntoView({ block: "nearest" });
  }, [cursor, menu]);
  const [results, Results] = use([]);
  effect(() => {
    let cancelled = false;
    if (query) {
      const t = setTimeout(
        () =>
          invoke("search", { query }).then((rows) => {
            if (!cancelled) Results(rows);
          }),
        160,
      );
      return () => {
        cancelled = true;
        clearTimeout(t);
      };
    } else Results([]);
  }, [query, messages.at(-1)?.id]);
  const visible = (
    query
      ? [...new Map([...results, ...messages].map((v) => [v.id, v])).values()]
      : messages
  ).filter(
    (v) =>
      (!filter || v[filter]) &&
      (!query ||
        pretty(v.display || v.text)
          .toLowerCase()
          .includes(query.toLowerCase())),
  );
  const items = [{ name: "所有人", id: "all" }, ...group].filter((p) =>
    [
      p.name,
      p.handle,
      p.role,
      pinyin(p.name, { toneType: "none", separator: "" }),
      pinyin(p.name, { pattern: "first", toneType: "none", separator: "" }),
    ]
      .join(" ")
      .toLowerCase()
      .includes(menu?.word.toLowerCase() || ""),
  );
  const set = (t) => {
    D(t);
    localStorage[room.id] = t;
  };
  const insert = (s, start = input.current.selectionStart) => {
    const el = input.current;
    set(draft.slice(0, start) + s + draft.slice(el.selectionEnd));
    U(null);
    E(false);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + s.length, start + s.length);
    });
  };
  const select = (p) => {
    if (p)
      insert("@" + (p.id === "all" ? "所有人" : p.handle) + " ", menu.start);
  };
  const mentionMember = (p) => {
    if (!p || p.id === "me" || p.deleted || !p.handle) return;
    const token = "@" + p.handle + " ";
    const el = input.current;
    if (!el) return;
    const pos = el.selectionStart ?? draft.length;
    const prefix = pos > 0 && !/\s/.test(draft[pos - 1]) ? " " : "";
    insert(prefix + token, pos);
  };
  if (mentionBridge) mentionBridge.current = mentionMember;
  if (annotateBridge)
    annotateBridge.current = ({ name, body, notesText }) => {
      A((old) => [...old, { name, body }]);
      const next = (draft ? draft.trimEnd() + "\n\n" : "") + notesText;
      set(next);
      requestAnimationFrame(() => input.current?.focus());
      say("已将标注图片和备注加入输入框");
    };
  const quoteSelection = (selectedText) => {
    const quoted =
      selectedText
        .split(/\r?\n/)
        .map((line) => "> " + line)
        .join("\n") + "\n\n";
    set((draft ? draft.trimEnd() + "\n\n" : "") + quoted);
    setSelPop(null);
    window.getSelection?.()?.removeAllRanges();
    requestAnimationFrame(() => input.current?.focus());
  };
  const jumpToMessage = (id) => {
    const el = scroll.current?.querySelector(`[data-msg-id="${id}"]`);
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    setFlashId(id);
    setTimeout(() => setFlashId((cur) => (cur === id ? "" : cur)), 1400);
  };
  const copyHarnessPrompt = (text) => {
    const formatted = formatHarnessPrompt({ text, room });
    call("copy", { text: formatted }).then(() =>
      say("已复制为 Harness 提示词，可直接粘贴给 Antigravity / Codex / DSH"),
    );
  };
  const copyReworkPrompt = (text) => {
    const formatted = formatReworkPrompt({ text, room });
    call("copy", { text: formatted }).then(() =>
      say("已复制为返工修复指令，可直接贴回 Harness 执行"),
    );
  };
  const appendToMemory = async (text) => {
    try {
      await invoke("appendMemory", { text });
      say("已将该结论追加到长期项目记忆（MEMORY.md）");
    } catch {}
  };
  const savePlanFile = async (text) => {
    try {
      const res = await invoke("savePlan", { text, title: room.name });
      setSavedPlan(res);
      say("方案已保存至 " + res.relative);
    } catch {}
  };
  const packNow = async (memberId = "") => {
    try {
      await invoke("packPlan", { memberId, focus: "" });
      say("已发起终版方案收敛");
    } catch {}
  };
  const rewindMsg = async (v) => {
    if (
      !confirm(
        "确定回退到此消息？该消息及之后的讨论记录将被移除并重置本群持久会话，原指令将退回输入框重新编辑。",
      )
    )
      return;
    try {
      const res = await invoke("rewind", { id: v.id, removeAfter: true });
      if (res?.text) set(pretty(res.text));
      requestAnimationFrame(() => input.current?.focus());
      say(`已回退并清理 ${res?.removedCount || 1} 条消息`);
    } catch {}
  };
  const update = (el) => {
    set(el.value);
    const m = el.value.slice(0, el.selectionStart).match(/@([^\s@]*)$/);
    U(m ? { word: m[1], start: m.index } : null);
    C(0);
  };
  const [overrides, override] = use({});
  const tagged = group.filter(
    (p) =>
      p.id !== "me" &&
      draft
        .split(/[\s，。！？、]+/)
        .some((t) => ["@所有人", "@" + p.handle, "@" + p.name].includes(t)),
  );
  const rootCmd = parseRootCommand(draft);
  const packCmd = rootCmd ? null : parsePackCommand(draft);
  const verifyCmd = rootCmd || packCmd ? null : parseVerifyCommand(draft);
  const order =
    room.mode === "静默模式" || rootCmd || packCmd || verifyCmd
      ? null
      : parseOrder(draft);
  const hasDraftImages = files.some((f) => f.body?.startsWith("data:image/"));
  const imageTargets = tagged.length
    ? tagged
    : group.filter((p) => p.id !== "me" && !p.deleted && !p.disabled && !p.muted);
  const textOnlyWarning =
    hasDraftImages &&
    imageTargets.length > 0 &&
    imageTargets.every((p) => {
      const a = accounts.find((x) => x.id === p.account);
      if (!a) return true;
      return !supportsVision(a, tuning(a, room.overrides?.[p.id], p, a).model);
    });
  const [plain, plainSet] = use(""),
    [info, infoSet] = use(null);
  const [remember, setRemember] = use(true);
  const [bindOnSend, setBindOnSend] = use(false);
  const memo = room.memo;
  const memoNames = [memo?.project?.name, memo?.brief?.name]
    .filter(Boolean)
    .join(" · ");
  const candidate = rootCmd ? "" : localPath(draft);
  const sharePath =
    room.mode !== "静默模式" && !order?.delay && candidate !== plain
      ? candidate
      : "";
  const alreadyBound =
    !!info?.folder &&
    info?.key === candidate &&
    (room.roots || []).some(
      (u) => u.toLowerCase() === (info.file || "").toLowerCase(),
    );
  const canRemember =
    (sharePath && (info?.key !== candidate || info.folder || info.handoff)) ||
    files.some((f) => f.shared && isHandoff(f.name, f.text));
  const memoAction = (mode, id) => invoke("memo", { mode, id }).catch(() => {});
  effect(() => {
    if (!sharePath) return;
    let live = true;
    const timer = setTimeout(
      () =>
        call("describePath", { path: sharePath }).then((details) => {
          if (live) infoSet({ ...details, key: sharePath });
        }),
      220,
    );
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [sharePath]);
  const sending = ref(false);
  const formatMentions = (raw) =>
    raw.replace(/@([a-zA-Z0-9_-]+|所有人)(?=\s|$)/g, (s, h, idx) => {
      if (idx && /[a-zA-Z0-9._%+-]/.test(raw[idx - 1])) return s;
      const p = group.find((p) => p.handle === h);
      return p || h === "所有人"
        ? (idx && !/\s/.test(raw[idx - 1]) ? " " : "") +
            "@[" +
            (p?.id || "all") +
            "]"
        : s;
    });
  const dispatchItem = async (payload) => {
    const text = formatMentions(payload.text || "");
    await invoke("send", {
      text,
      reply: payload.replyId,
      attachments: payload.files || [],
      sharePath: payload.sharePath || "",
      bindRoot: !!payload.bindRoot,
      remember: !!payload.remember,
      skipMemo: !!payload.skipMemo,
      overrides: payload.overrides || {},
    });
  };
  const send = async (opts = {}) => {
    if (reading) return say("请等待文件解析完成");
    if (sharedSize > 40000) return say("本次正文合计超过 4 万字，请分开发送");
    if (sending.current || (!draft.trim() && !files.length)) return;
    const payload = {
      id: Date.now() + "-" + Math.random().toString(36).slice(2, 6),
      text: draft,
      replyId: reply?.id,
      files,
      sharePath,
      bindRoot: !!sharePath && !!info?.folder && bindOnSend && !alreadyBound,
      remember: !!canRemember && remember,
      skipMemo: (!!candidate && !sharePath) || (!!canRemember && !remember),
      overrides: Object.fromEntries(
        tagged.map((p) => [p.id, overrides[p.id]]).filter((e) => e[1]),
      ),
    };
    if (
      roomBusy &&
      autoQueue &&
      !opts.forceNow &&
      !rootCmd &&
      !packCmd &&
      !order &&
      !sharePath
    ) {
      setFollowQueue((old) => [...old, payload]);
      set("");
      U(null);
      A([]);
      Y(null);
      E(false);
      override({});
      say("已排入追问队列，本轮结束后自动发送（Ctrl+Enter 可立即插队）");
      return;
    }
    sending.current = true;
    try {
      await dispatchItem(payload);
      override({});
      plainSet("");
      setRemember(true);
      setBindOnSend(false);
      setQueuePaused(false);
    } catch {
      return;
    } finally {
      sending.current = false;
    }
    set("");
    U(null);
    A([]);
    Y(null);
    E(false);
    Q("");
    F("");
    atBottom.current = true;
    input.current.focus();
  };
  effect(() => {
    const prevBusy = wasBusy.current;
    wasBusy.current = roomBusy;
    if (prevBusy && !roomBusy && followQueue.length && !sendingQueue.current) {
      const latestLog = state.logs[0];
      const recentFail =
        latestLog &&
        Date.now() - latestLog.time < 15000 &&
        /失败|异常|已停止|意外中断|预算|超时|时限/.test(latestLog.text);
      if (recentFail) {
        setQueuePaused(true);
        say("上一轮执行异常或已停止，追问队列已自动暂停");
        return;
      }
      if (!queuePaused) {
        const [head, ...rest] = followQueue;
        sendingQueue.current = true;
        setFollowQueue(rest);
        dispatchItem(head)
          .catch(() => {
            setFollowQueue((cur) => [head, ...cur]);
            setQueuePaused(true);
          })
          .finally(() => {
            sendingQueue.current = false;
          });
      }
    }
  }, [roomBusy, followQueue, queuePaused, state.logs[0]?.id]);
  const moveQueue = (idx, delta) =>
    setFollowQueue((old) => {
      const next = [...old];
      const target = idx + delta;
      if (target < 0 || target >= next.length) return old;
      [next[idx], next[target]] = [next[target], next[idx]];
      return next;
    });
  const editQueue = (id) => {
    const item = followQueue.find((u) => u.id === id);
    if (!item) return;
    setFollowQueue((old) => old.filter((u) => u.id !== id));
    set(item.text || "");
    if (item.files?.length) A(item.files);
    requestAnimationFrame(() => input.current?.focus());
  };
  const sendQueueNow = async (id) => {
    const item = followQueue.find((u) => u.id === id);
    if (!item) return;
    setFollowQueue((old) => old.filter((u) => u.id !== id));
    setQueuePaused(false);
    try {
      await dispatchItem(item);
    } catch {
      setFollowQueue((old) => [item, ...old]);
      setQueuePaused(true);
    }
  };
  const mergeQueueAll = async () => {
    if (!followQueue.length) return;
    const allItems = [...followQueue];
    const merged = {
      text: allItems.map((u) => u.text).filter(Boolean).join("\n\n"),
      files: allItems.flatMap((u) => u.files || []),
    };
    setFollowQueue([]);
    setQueuePaused(false);
    try {
      await dispatchItem(merged);
    } catch {
      setFollowQueue(allItems);
      setQueuePaused(true);
    }
  };
  const resumeQueue = async () => {
    setQueuePaused(false);
    if (!roomBusy && followQueue.length) {
      await sendQueueNow(followQueue[0].id);
    }
  };
  function key(e) {
    if (e.nativeEvent.isComposing) return;
    if (menu && items.length) {
      if (e.key === "Escape") {
        U(null);
        return;
      }
      if (["ArrowUp", "ArrowDown", "Enter"].includes(e.key)) {
        e.preventDefault();
        if (e.key === "Enter") select(items[cursor]);
        else
          C(
            (cursor + (e.key === "ArrowUp" ? -1 : 1) + items.length) %
              items.length,
          );
        return;
      }
    }
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      send({ forceNow: e.ctrlKey || e.metaKey });
    }
  }
  effect(() => {
    if (atBottom.current && scroll.current)
      scroll.current.scrollTop = scroll.current.scrollHeight;
  }, [
    messages.at(-1)?.id,
    drafts.map((x) => x.draft.length + ":" + (x.steps?.length || 0)).join(),
    filter,
  ]);
  const [reading, setReading] = use(false);
  const readLocal = async () => {
    setReading(true);
    try {
      const f = await call("readSelected");
      if (!f) return;
      A((old) => [
        ...old,
        { name: f.name + ".txt", text: f.text, length: f.length, shared: true },
      ]);
    } catch {
    } finally {
      setReading(false);
    }
  };
  const sharedSize = files.reduce((n, f) => n + (f.text?.length || 0), 0);
  const addHandoff = (name, text) => {
    if (!text.trim() || text.includes("\0")) return say("交接书没有可读文字");
    A((old) => [
      ...old,
      {
        name,
        text: text.slice(0, 40000),
        length: text.length,
        shared: true,
        handoff: true,
      },
    ]);
  };
  const attach = async (list, recognize = false) => {
    for (const f of Array.from(list)) {
      if (f.size > 10485760) {
        say("单个附件超过 10 MB");
        continue;
      }
      if (recognize && /\.(md|txt|markdown)$/i.test(f.name)) {
        const text = await f.text();
        if (isHandoff(f.name, text) && !/^\.env/i.test(f.name)) {
          addHandoff(f.name, text);
          continue;
        }
      }
      const body = await load(f);
      A((old) => [...old, { name: f.name, body }]);
    }
  };
  const chosen = visible
    .filter((v) => picked.includes(v.id))
    .map((v) => who(v.author)?.name + "：" + pretty(v.display || v.text))
    .join("\n");
  const copy = (text) => call("copy", { text }).then(() => say("已复制"));
  const render = (text) => (
    <Markdown
      remarkPlugins={[gfm, math]}
      rehypePlugins={[katex, highlight]}
      components={{
        pre: ({ children }) => <CodeBlock onCopy={copy}>{children}</CodeBlock>,
        a: ({ href, children }) =>
          href?.startsWith("#member-") ? (
            <button
              className="mention"
              onClick={() => profile(who(href.slice(8)))}
            >
              {children}
            </button>
          ) : (
            <span
              className="link"
              title="点击复制链接，右键可在浏览器打开"
              onClick={() => copy(href || "")}
              onContextMenu={(e) => {
                if (!href) return;
                showMenu?.(e, [
                  /^https?:\/\//i.test(href) && {
                    label: "在默认浏览器中打开",
                    fn: () => call("openExternal", { url: href }),
                  },
                  { label: "复制链接", fn: () => copy(href) },
                ]);
              }}
            >
              {children}
            </span>
          ),
        img: ({ alt }) => <span>{alt}</span>,
      }}
    >
      {text.replace(/@\[([a-z0-9-]+)\]/gi, (_, id) =>
        id === "all"
          ? "**@所有人**"
          : "[@" +
            (who(id)?.name || "成员").replace(/[\[\]]/g, "") +
            "](#member-" +
            id +
            ")",
      )}
    </Markdown>
  );
  const recent = state.logs
    .slice(0, 2)
    .find((l) => /失败|未绑定|预算|时限/.test(l.text));
  const first = !messages.length;
  return (
    <>
      <div className="row tools">
        <Btn
          n="Search"
          t="搜索消息"
          fn={() => {
            H(!mode);
            Q("");
          }}
        />
        {mode && (
          <input
            autoFocus
            value={query}
            onChange={(e) => Q(e.target.value)}
            placeholder="搜索聊天记录"
          />
        )}
        {["star", "pinned"].map((k, i) => (
          <Btn
            key={k}
            n={i ? "Pin" : "Star"}
            t={i ? "置顶消息" : "收藏消息"}
            cls={filter === k ? "selected" : ""}
            fn={() => F(filter === k ? "" : k)}
          />
        ))}
        <span className="grow" />
        <Btn
          n="ShieldCheck"
          t="对 Harness 跑完后的代码变更、测试日志与截图发起独立验收（支持 /verify）"
          fn={() => open("verify")}
        >
          验收交付
        </Btn>
        <Btn
          n="FileCheck2"
          t="将本群讨论收敛为可直接交给 Harness（Antigravity / Codex / DSH）执行的终版方案"
          fn={(e) => {
            const avail = group.filter(
              (p) => p.id !== "me" && !p.deleted && !p.disabled && !p.muted,
            );
            if (avail.length <= 1) return packNow(avail[0]?.id || "");
            showMenu?.(e, [
              { header: "选择收敛终版方案的成员" },
              { label: "自动选择（主持人 / 最近发言）", fn: () => packNow("") },
              { sep: true },
              ...avail.map((p) => ({
                label: `由 @${p.name} 收敛方案`,
                fn: () => packNow(p.id),
              })),
            ]);
          }}
        >
          收敛方案
        </Btn>
        {picked.length > 0 && (
          <>
            <button onClick={() => copy(chosen)}>
              复制 {picked.length} 条
            </button>
            <button onClick={() => open("forward", chosen)}>转发</button>
            <button onClick={() => K([])}>取消</button>
          </>
        )}
        <Btn
          n="Download"
          t="导出全部聊天记录"
          fn={async () =>
            save(
              room.name + ".md",
              (await invoke("state", { limit: 1000000 })).messages
                .map(
                  (v) =>
                    "### " +
                    who(v.author)?.name +
                    " · " +
                    date(v.time) +
                    "\n\n" +
                    pretty(v.display || v.text),
                )
                .join("\n\n"),
            )
          }
        />
      </div>
      <div className="timelineWrap">
        <div
          className="timeline scroll"
          ref={scroll}
          onScroll={(e) => {
            const el = e.target;
            const gap = el.scrollHeight - el.clientHeight - el.scrollTop;
            atBottom.current = gap < 70;
            setShowBottom(gap > 220);
          }}
          onMouseUp={() => {
            const sel = window.getSelection?.();
            const text = sel?.toString().trim() || "";
            if (text.length < 2 || !sel?.rangeCount) {
              setSelPop(null);
              return;
            }
            const rect = sel.getRangeAt(0).getBoundingClientRect();
            if (!rect.width && !rect.height) {
              setSelPop(null);
              return;
            }
            setSelPop({
              text: text.slice(0, 4000),
              x: Math.max(96, Math.min(window.innerWidth - 96, rect.left + rect.width / 2)),
              y: Math.max(48, rect.top - 8),
            });
          }}
          onClick={() => {
            X(null);
            U(null);
            E(false);
            if (!window.getSelection?.()?.toString().trim()) setSelPop(null);
          }}
        >
        {messages.length >= limit && (
          <button onClick={more}>加载更早消息</button>
        )}
        {first && (
          <div className="welcome">
            <div className="welcomeIcon">
              <I n="Landmark" s={36} />
            </div>
            <h2>{room.name}</h2>
            <p>
              {group.length === 1
                ? "把不同账号的 AI 成员邀请到同一个群聊。"
                : "输入 @ 选择成员，开始协作。"}
            </p>
            {group.length === 1 && (
              <div className="steps">
                {[
                  [
                    "HardDrive",
                    "数据存储位置",
                    dataDir
                      ? "当前：" + dataDir + "（点击可改到其他磁盘）"
                      : "选择聊天记录与数据存放的磁盘位置",
                    () => open("settings"),
                    !!dataDir,
                  ],
                  [
                    "KeyRound",
                    "连接账号",
                    "Codex、Antigravity、Gemini、DeepSeek 或自定义 API",
                    () => open("accounts"),
                    accounts.length,
                  ],
                  [
                    "ContactRound",
                    "创建成员",
                    "设置身份、职责与工作权限",
                    () => edit(),
                    agents.length,
                  ],
                  [
                    "UserRoundPlus",
                    "邀请入群",
                    "选择成员和讨论规则",
                    invite,
                    0,
                  ],
                ].map(([n, t, d, fn, ok]) => (
                  <button key={t} onClick={fn}>
                    <I n={ok ? "CircleCheck" : n} s={21} />
                    <div className="grow">
                      <b>{t}</b>
                      <small>{d}</small>
                    </div>
                    <I n="ChevronRight" s={16} />
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        {!first && !visible.length && <p className="muted">没有匹配的消息</p>}
        {visible.map((v) => {
          const p = who(v.author),
            mine = p?.id === "me",
            quote = messages.find((u) => u.id === v.reply);
          const openMsgMenu = (e) => {
            const sel = window.getSelection?.()?.toString().trim();
            const fullText = pretty(v.display || v.text);
            const canMention = p && !mine && p.id !== "system" && !p.deleted;
            showMenu?.(e, [
              !v.revoked &&
                sel && {
                  label: "引用选中段到输入框",
                  fn: () => quoteSelection(sel),
                },
              !v.revoked &&
                sel && {
                  label: "复制选中内容",
                  fn: () => copy(sel),
                },
              !v.revoked && {
                label: "复制消息",
                fn: () => copy(fullText),
              },
              !v.revoked && {
                label: "复制为 Harness 提示词",
                fn: () => copyHarnessPrompt(fullText),
              },
              !v.revoked && {
                label: "复制为返工指令给 Harness",
                fn: () => copyReworkPrompt(fullText),
              },
              !v.revoked && {
                label: "保存方案到项目目录",
                fn: () => savePlanFile(fullText),
              },
              !v.revoked && {
                label: "追加结论到 MEMORY.md",
                fn: () => appendToMemory(fullText),
              },
              !v.revoked && { sep: true },
              !v.revoked && {
                label: "引用回复",
                fn: () => {
                  Y(v);
                  input.current?.focus();
                },
              },
              canMention && {
                label: `@${p.name}`,
                fn: () => mentionMember(p),
              },
              mine &&
                !v.revoked && {
                  label: "重新编辑",
                  fn: () => {
                    set(fullText);
                    requestAnimationFrame(() => input.current?.focus());
                  },
                },
              mine &&
                !v.revoked && {
                  label: "回退到此消息并重编",
                  danger: true,
                  fn: () => rewindMsg(v),
                },
              !v.revoked &&
                !v.taskId &&
                v.author !== "system" && {
                  label: "重新生成",
                  fn: () => invoke("retry", { id: v.id }),
                },
              !v.revoked && { sep: true },
              !v.revoked && {
                label: v.star ? "取消收藏" : "收藏",
                fn: () => invoke("flag", { id: v.id, star: !v.star }),
              },
              !v.revoked && {
                label: v.pinned ? "取消置顶" : "置顶",
                fn: () => invoke("flag", { id: v.id, pinned: !v.pinned }),
              },
              !v.revoked && {
                label: picked.includes(v.id) ? "取消多选" : "多选",
                fn: () =>
                  K(
                    picked.includes(v.id)
                      ? picked.filter((id) => id !== v.id)
                      : [...picked, v.id],
                  ),
              },
              !v.revoked && {
                label: "转发",
                fn: () => open("forward", fullText),
              },
              !v.revoked && {
                label: "创建任务",
                fn: async () => {
                  await invoke("task", { title: fullText.slice(0, 150) });
                  open("board");
                },
              },
              { sep: true },
              !v.revoked && {
                label: "撤回消息",
                danger: true,
                fn: () => invoke("revoke", { id: v.id }),
              },
              {
                label: "彻底删除",
                danger: true,
                fn: () => {
                  if (!confirm("确定彻底删除这条消息？（不可恢复）")) return;
                  invoke("deleteMessage", { id: v.id });
                },
              },
            ]);
          };
          return (
            <article
              key={v.id}
              data-msg-id={v.id}
              className={(mine ? "mine" : "") + (flashId === v.id ? " flash" : "")}
              onContextMenu={openMsgMenu}
            >
              <Avatar
                p={p}
                fn={() => profile(p)}
                title={
                  p && !mine && p.id !== "system" && !p.deleted
                    ? "点击查看资料，双击快速 @" + p.name
                    : undefined
                }
                onDoubleClick={() => mentionMember(p)}
              />
              <div className="body">
                <div className="by">
                  <b onClick={() => profile(p)}>{p?.name}</b>{" "}
                  <small>{date(v.time)}</small>
                  {!v.revoked && v.localShared && (
                    <small>
                      {memo?.project?.id === v.id || memo?.brief?.id === v.id
                        ? "已关联"
                        : v.localShared}
                    </small>
                  )}
                  {mine &&
                    !v.revoked &&
                    (v.localShared?.includes("项目") ||
                      (v.localShared && isHandoff(localPath(v.text))) ||
                      v.attachments?.some(
                        (f) => f.shared && (f.handoff || isHandoff(f.name)),
                      )) &&
                    memo?.project?.id !== v.id &&
                    memo?.brief?.id !== v.id && (
                      <button
                        title="将此资料持续用于本会话，替换之前的同类资料"
                        onClick={() => memoAction("pin", v.id)}
                      >
                        记住资料
                      </button>
                    )}
                  {v.taskId && (
                    <button onClick={() => open("board")}>查看任务</button>
                  )}
                </div>
                {v.revoked ? (
                  <small>消息已撤回</small>
                ) : (
                  <>
                    <div className="bubble">
                      {quote && (
                        <blockquote>
                          {who(quote.author)?.name} ·{" "}
                          {pretty(quote.display || quote.text).slice(0, 110)}
                        </blockquote>
                      )}
                      <Steps steps={v.steps} />
                      {render(v.display || v.text)}
                      {v.attachments?.map((f) => (
                        <Attachment
                          key={f.id}
                          file={f}
                          call={call}
                          onPreview={onPreview}
                          showMenu={showMenu}
                          say={say}
                        />
                      ))}
                    </div>
                    <div>
                      {v.star ? "⭐" : ""}
                      {v.pinned ? "📌" : ""}
                      {v.reaction}
                    </div>
                    <div
                      className={
                        "actions row " +
                        (extra === v.id || picked.includes(v.id) ? "show" : "")
                      }
                      onClick={(e) => e.stopPropagation()}
                    >
                      <Btn
                        t="引用"
                        n="Reply"
                        fn={() => {
                          Y(v);
                          input.current.focus();
                        }}
                      />
                      <Btn
                        t="复制"
                        n="Copy"
                        fn={() => copy(pretty(v.display || v.text))}
                      />
                      {!mine && v.author !== "system" && (
                        <>
                          <Btn
                            t="复制为 Harness 提示词（适配 Antigravity / Codex / DSH）"
                            n="Rocket"
                            fn={() =>
                              copyHarnessPrompt(pretty(v.display || v.text))
                            }
                          />
                          <Btn
                            t="复制为返工指令给 Harness"
                            n="Wrench"
                            fn={() =>
                              copyReworkPrompt(pretty(v.display || v.text))
                            }
                          />
                          <Btn
                            t="保存方案到项目目录（docs/plans）"
                            n="FileDown"
                            fn={() => savePlanFile(pretty(v.display || v.text))}
                          />
                          <Btn
                            t="追加该结论到本群 MEMORY.md"
                            n="BookmarkPlus"
                            fn={() =>
                              appendToMemory(pretty(v.display || v.text))
                            }
                          />
                        </>
                      )}
                      <Btn
                        n="ThumbsUp"
                        t="回应"
                        fn={() =>
                          invoke("flag", {
                            id: v.id,
                            reaction: v.reaction ? "" : "👍",
                          })
                        }
                      />
                      <Btn
                        n={picked.includes(v.id) ? "CheckSquare" : "Ellipsis"}
                        t="更多"
                        fn={() => X(extra === v.id ? null : v.id)}
                      />
                      {extra === v.id && (
                        <div className="pop">
                          {[
                            ["收藏", "star"],
                            ["置顶", "pinned"],
                            [
                              "多选",
                              () =>
                                K(
                                  picked.includes(v.id)
                                    ? picked.filter((id) => id !== v.id)
                                    : [...picked, v.id],
                                ),
                            ],
                            [
                              "转发",
                              () =>
                                open("forward", pretty(v.display || v.text)),
                            ],
                            ...(v.taskId || v.author === "system"
                              ? []
                              : [
                                  [
                                    "重新生成",
                                    () => invoke("retry", { id: v.id }),
                                  ],
                                ]),
                            [
                              "创建任务",
                              async () => {
                                await invoke("task", {
                                  title: pretty(v.display || v.text).slice(
                                    0,
                                    150,
                                  ),
                                });
                                open("board");
                              },
                            ],
                            ["撤回", () => invoke("revoke", { id: v.id })],
                          ].map(([t, f]) => (
                            <button
                              key={t}
                              onClick={() => {
                                typeof f === "string"
                                  ? invoke("flag", { id: v.id, [f]: !v[f] })
                                  : f();
                                X(null);
                              }}
                            >
                              {v[f] ? "取消" : ""}
                              {t}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </>
                )}
              </div>
            </article>
          );
        })}
        {drafts.map((v, i) => (
          <article key={v.id + "-" + i}>
            <Avatar p={who(v.id)} />
            <div className="body">
              <div className="by">
                <b>{who(v.id)?.name}</b>{" "}
                <small>{v.status || "处理中"}</small>
              </div>
              <div className="bubble">
                <Steps steps={v.steps} live />
                {v.draft ? (
                  pretty(v.draft)
                ) : (
                  <span className="muted">
                    {v.status || "正在执行本地任务…"}
                  </span>
                )}
              </div>
            </div>
          </article>
        ))}
        </div>
        <MessageRail
          messages={visible}
          pretty={pretty}
          onJump={jumpToMessage}
        />
        <SelectionQuote
          popup={selPop}
          onQuote={quoteSelection}
          onCopy={(t) => {
            copy(t);
            setSelPop(null);
          }}
        />
        {showBottom && (
          <button
            type="button"
            className="toBottom"
            onClick={() => {
              if (!scroll.current) return;
              atBottom.current = true;
              setShowBottom(false);
              scroll.current.scrollTo({
                top: scroll.current.scrollHeight,
                behavior: "smooth",
              });
            }}
          >
            <I n="ArrowDown" s={14} /> 回到底部
          </button>
        )}
      </div>
      {recent &&
        recent.id !== dismissedLog &&
        /失败|未绑定|预算|时限|超时/.test(recent.text) && (
          <div className="notice row">
            <span className="grow">{recent.text}</span>
            {/时限|超时/.test(recent.text) && room.seconds > 0 && (
              <button
                onClick={async () => {
                  await call("room", { ...room, seconds: 0 });
                  setDismissedLog(recent.id);
                  say("已将本群设为不限时");
                }}
              >
                改为不限时
              </button>
            )}
            <Btn n="X" s={14} t="关闭提示" fn={() => setDismissedLog(recent.id)} />
          </div>
        )}
      {memo?.progress?.length > 0 && !memo.paused && (
        <details
          style={{
            padding: "5px 16px",
            maxHeight: 155,
            overflow: "auto",
            fontSize: 12,
            overflowWrap: "anywhere",
          }}
        >
          <summary style={{ cursor: "pointer" }}>
            最近交接 · {memo.progress[0].status} · {memo.lastUpdate}
          </summary>
          {memo.progress.map((item) => (
            <div key={item.task} style={{ margin: "8px 0" }}>
              <b>
                {item.title} · {item.status}
              </b>
              　{item.owner} · {new Date(item.time).toLocaleString()}
              <div>{item.result}</div>
              <div>下一步　{item.next}</div>
            </div>
          ))}
        </details>
      )}
      {memo && (
        <div
          className="row"
          style={{
            padding: "4px 16px",
            fontSize: 12,
            background: "var(--soft)",
          }}
        >
          <I n="BookOpen" s={15} />
          <span
            className="grow cut"
            title={[memo.project?.path, memo.brief?.path || memo.brief?.name]
              .filter(Boolean)
              .join("\n")}
          >
            {memo.paused ? "已暂停" : "会话资料"}　{memoNames}
          </span>
          <button
            title={
              memo.lastUpdate ||
              "交付后自动追加至 " +
                (memo.brief?.path ||
                  (memo.project?.path
                    ? memo.project.path + "\\PROJECT_STATE.md"
                    : "本会话"))
            }
            onClick={() => memoAction("auto")}
          >
            {memo.auto === false ? "交接已关" : "自动交接 ✓"}
          </button>
          <button onClick={() => memoAction(memo.paused ? "resume" : "pause")}>
            {memo.paused ? "恢复资料" : "暂停资料"}
          </button>
          <button
            title="解除自动关联，保留历史消息"
            onClick={() => memoAction("forget")}
          >
            忘记资料
          </button>
        </div>
      )}
      {savedPlan && (
        <div className="planSavedBar row">
          <I n="FileCheck2" s={15} />
          <span className="grow cut" title={savedPlan.path}>
            方案已落盘：<b>{savedPlan.relative}</b>
          </span>
          <button
            type="button"
            className="primary"
            onClick={() => copy(savedPlan.harnessHint)}
          >
            复制 Harness 执行指令
          </button>
          <button
            type="button"
            onClick={() => call("openPath", { path: savedPlan.path }).catch(() => {})}
          >
            在资源管理器定位
          </button>
          <Btn n="X" s={14} t="关闭" fn={() => setSavedPlan(null)} />
        </div>
      )}
      <div
        className="composer"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          attach(e.dataTransfer.files, true);
        }}
      >
        <QueueTray
          queue={followQueue}
          paused={queuePaused}
          onMove={moveQueue}
          onEdit={editQueue}
          onRemove={(id) =>
            setFollowQueue((old) => old.filter((u) => u.id !== id))
          }
          onSendNow={sendQueueNow}
          onMergeAll={mergeQueueAll}
          onResume={resumeQueue}
          onClear={() => {
            setFollowQueue([]);
            setQueuePaused(false);
          }}
        />
        <Tuning
          once
          people={tagged}
          accounts={accounts}
          values={overrides}
          base={room.overrides}
          change={override}
        />
        {menu && items.length > 0 && (
          <div className="choices">
            {items.map((p, i) => (
              <button
                className={cursor === i ? "selected" : ""}
                key={p.id}
                onMouseDown={(e) => {
                  e.preventDefault();
                  select(p);
                }}
              >
                <MemberAvatar p={p} size={25} accounts={accounts} room={room} override={overrides[p.id]} />
                {p.name}
                <small>{p.handle}</small>
              </button>
            ))}
          </div>
        )}
        {reply && (
          <div className="row">
            <span className="grow cut">引用 · {pretty(reply.text)}</span>
            <Btn n="X" fn={() => Y(null)} />
          </div>
        )}
        {candidate && !order?.delay && room.mode !== "静默模式" && (
          <div
            className="row"
            style={{
              padding: "6px 8px",
              background: "var(--soft)",
              borderRadius: 8,
            }}
          >
            <I n={info?.folder ? "Folder" : "FileText"} s={16} />
            <small
              className="grow"
              style={{
                overflowWrap: "anywhere",
                maxHeight: 68,
                overflowY: "auto",
              }}
              title={candidate}
            >
              {!sharePath
                ? "仅发送路径文字"
                : info?.key === candidate
                  ? info.error ||
                    (info.folder
                      ? "参与的 AI 可读取此项目及子目录"
                      : "AI 将收到文件正文，最多 4 万字") +
                      " · " +
                      info.file +
                      (info.handoff ? " · 交接书 " + info.handoff : "")
                  : "AI 只读 · " + candidate}
            </small>
            {sharePath && info?.key === candidate && info.folder && !info.error && (
              alreadyBound ? (
                <small style={{ color: "var(--blue)" }}>已绑定工作区 ✓</small>
              ) : (
                <button
                  onClick={async () => {
                    try {
                      await invoke("bindRoot", { path: info.file });
                      say("已绑定工作区 · " + info.file);
                    } catch {}
                  }}
                >
                  绑定为工作区
                </button>
              )
            )}
            <button onClick={() => plainSet(sharePath ? candidate : "")}>
              {sharePath ? "只发文字" : "允许读取"}
            </button>
          </div>
        )}
        {sharePath &&
          info?.key === candidate &&
          info.folder &&
          !info.error &&
          !alreadyBound && (
            <label className="row" style={{ fontSize: 12 }}>
              <input
                type="checkbox"
                checked={bindOnSend}
                onChange={(e) => setBindOnSend(e.target.checked)}
              />
              发送时同时绑定为本群共享工作区（支持 AI 按权限读写）
            </label>
          )}
        {!!canRemember && (
          <label className="row" style={{ fontSize: 12 }}>
            <input
              type="checkbox"
              checked={remember}
              onChange={(e) => setRemember(e.target.checked)}
            />
            记住项目或交接书，后续 AI 可读取
            {memo?.auto === false ? "" : "，交付时自动追加交接记录"}
          </label>
        )}
        {textOnlyWarning && (
          <div className="verifyWarn row" style={{ marginBottom: 6 }}>
            <I n="AlertTriangle" s={14} />
            <small>
              当前目标成员均为纯文本模型，无法直接看图；建议补充文字描述，或 @ 一位支持视觉的成员先看图转述。
            </small>
          </div>
        )}
        {reading && <small>正在提取文字…</small>}
        {!!sharedSize && (
          <small
            style={{
              display: "block",
              color: sharedSize > 40000 ? "#d85b45" : "var(--blue)",
            }}
          >
            发送后本轮参与的 AI 将收到正文 · {sharedSize}/40000 字 ·
            请勿分享敏感信息
          </small>
        )}
        {files.map((f, i) =>
          f.shared ? (
            <details key={i}>
              <summary style={{ cursor: "pointer" }}>
                {f.handoff ? "交接书 · " + f.name : f.name.slice(0, -4)} ·{" "}
                {f.length > f.text.length
                  ? "仅前 " + f.text.length + " 字 / 共 " + f.length + " 字"
                  : f.length + " 字"}{" "}
                · 预览{" "}
                <button
                  onClick={(e) => {
                    e.preventDefault();
                    A(files.filter((u) => u !== f));
                  }}
                >
                  移除
                </button>
              </summary>
              <pre
                style={{
                  maxHeight: 120,
                  overflow: "auto",
                  whiteSpace: "pre-wrap",
                  userSelect: "text",
                }}
              >
                {f.text}
              </pre>
            </details>
          ) : (
            <span className="row" key={i}><button onClick={() => A(files.filter((u) => u !== f))}>
              {f.body.startsWith("data:image/") && (
                <img src={f.body} height="36" />
              )}
              {f.name} · {/^data:image\/(png|jpeg|webp|gif);base64,/.test(f.body) ? "发送给视觉成员" : f.webUpload ? "发送原件" : "仅附件"} ×
            </button>
            {!/^data:image\/(png|jpeg|webp|gif);base64,/.test(f.body) && group.some(m=>accounts.some(a=>a.id===m.account && a.provider==="geminiWeb")) &&
              <label><input type="checkbox" checked={!!f.webUpload} onChange={e=>A(files.map(u=>u===f?{...u,webUpload:e.target.checked}:u))}/> 原件发给 Gemini Web</label>}
            </span>
          ),
        )}
        <div className="row">
          <Btn t="表情" n="Smile" fn={() => E(!emoji)} />
          {emoji &&
            ["👍", "🤔", "👏", "✅", "😊", "🚀"].map((s) => (
              <button key={s} onClick={() => insert(s)}>
                {s}
              </button>
            ))}
          <Btn
            t="提及成员"
            n="AtSign"
            fn={() => {
              const i = input.current.selectionStart;
              insert("@");
              U({ word: "", start: i });
              C(0);
            }}
          />
          <Btn
            n="Clock"
            t="定时提醒 · 修改时间和内容后发送"
            fn={() => insert("10 秒后提醒我 ")}
          />
          <Btn
            n="ListChecks"
            t="后台任务 · 填写内容后发送"
            fn={() => insert("后台任务 ")}
          />
          <Btn
            n="FolderPlus"
            t="绑定项目目录 · 也可在输入框发送 /bind <路径> 或 绑定目录 <路径>"
            fn={async () => {
              const f = await call("folder");
              if (!f) return;
              try {
                const res = await invoke("bindRoot", { path: f });
                say(
                  res.added
                    ? "已绑定工作区 · " + res.path
                    : "该目录已在工作区中 · " + res.path,
                );
              } catch {}
            }}
          >
            绑目录
          </Btn>
          <Btn
            n="FileText"
            t="让 AI 读文件 · 选择本地文件并预览正文"
            fn={readLocal}
          >
            读文件
          </Btn>
          <Btn
            n="Paperclip"
            t="添加附件 · 图片发送给视觉成员，其他原件可选发给 Gemini Web"
            fn={() => picker.current.click()}
          />
          <input
            hidden
            type="file"
            multiple
            ref={picker}
            onChange={(e) => {
              attach(e.target.files);
              e.target.value = "";
            }}
          />
          <Btn
            n="CodeXml"
            t="代码块"
            fn={() => insert("`‍``\n\n`‍``".replaceAll("\u200d", ""))}
          />
        </div>
        <textarea
          ref={input}
          placeholder={
            "发送消息、粘贴路径、输入 /bind 绑定目录、/pack 收敛方案或 @ 提及成员"
          }
          value={draft}
          onChange={(e) => update(e.target)}
          onKeyDown={key}
          onPaste={(e) => {
            if (e.clipboardData.files.length) {
              e.preventDefault();
              attach(e.clipboardData.files, true);
              return;
            }
            const content = e.clipboardData.getData("text/plain");
            if (content.includes("\n") && isHandoff("", content)) {
              e.preventDefault();
              addHandoff("交接书.md", content);
            }
          }}
        />
        <div className="row">
          <label
            style={{
              fontSize: 12,
              color: "var(--muted)",
              display: "inline-flex",
              alignItems: "center",
              gap: 4,
              cursor: "pointer",
            }}
            title="AI 输出时发出的新指令先排入输入框上方队列，本轮完成后自动续发；Ctrl+Enter 可随时立即插队"
          >
            <input
              type="checkbox"
              checked={autoQueue}
              onChange={(e) => setAutoQueue(e.target.checked)}
            />
            忙碌时排队
          </label>
          <span className="grow" />
          <small>
            {rootCmd
              ? rootCmd.action === "list"
                ? "工作区指令 · 查看已绑定目录"
                : rootCmd.action === "unbind"
                  ? "工作区指令 · 解绑共享目录"
                  : "工作区指令 · 绑定共享目录" +
                    (rootCmd.rest ? "并执行后续任务" : "（不消耗模型调用）")
              : packCmd
                ? "收敛终版方案 · 输出可直接交给 Harness 执行的实施文档"
                : verifyCmd
                  ? "独立验收交付 · 自动采集工作区 Git 变更与最新方案基准"
                  : order
                  ? order.reminder
                    ? "定时提醒 · 不调用模型"
                    : order.delay
                      ? "定时执行 · 到点调用模型"
                      : "后台任务 · 结束后汇报"
                  : roomBusy && autoQueue
                    ? "Enter 加入队列 · Ctrl+Enter 立即插队 · Shift+Enter 换行"
                    : "Enter 发送 · Shift + Enter 换行"}
          </small>
          <Btn n="SendHorizontal" cls="primary" fn={() => send()}>
            {rootCmd
              ? rootCmd.action === "bind"
                ? "绑定"
                : "执行"
              : packCmd
                ? "收敛"
                : verifyCmd
                  ? "验收"
                  : order?.delay
                  ? "安排"
                  : order
                    ? "执行"
                    : roomBusy && autoQueue
                      ? "排队"
                      : "发送"}
          </Btn>
        </div>
      </div>
    </>
  );
}
createRoot(document.getElementById("root")).render(<App />);
