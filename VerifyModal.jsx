import React, { useEffect, useState } from "react";
import { supportsVision } from "./pricing.mjs";
import { tuning } from "./tuning.mjs";
import { AlertTriangle, CheckCircle2, Eye, FileCheck2, ImagePlus, ShieldCheck, X } from "lucide-react";

const readDataUrl = (file) =>
  new Promise((ok, no) => {
    const r = new FileReader();
    r.onload = () => ok(r.result);
    r.onerror = no;
    r.readAsDataURL(file);
  });

export function VerifyModal({ room, group, state: {accounts, messages}, call, close, say }) {
  const avail = group.filter(
    (p) => p.id !== "me" && !p.deleted && !p.disabled && !p.muted && p.policy !== "关闭" && accounts.some(a=>a.id===p.account),
  );
  const [info, setInfo] = useState(null);
  const [failed,setFailed]=useState(false);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(() => avail.map((m) => m.id));
  const [planPath, setPlanPath] = useState("");
  const [harnessLog, setHarnessLog] = useState("");
  const [allowAutoTest, setAllowAutoTest] = useState(false);
  const [images, setImages] = useState([]);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setLoading(true);
    call("inspectVerify", { roomId: room.id })
      .then((res) => {
        setInfo(res);
        if (res?.plans?.length) setPlanPath(res.plans[0].path);
      })
      .catch(() => setFailed(true))
      .finally(() => setLoading(false));
  }, [room.id]);

  const memberVision = (m) => {
    const a = accounts.find((x) => x.id === m.account);
    if (!a) return false;
    const sel = tuning(a, room.overrides?.[m.id], m, a);
    return supportsVision(a, sel.model);
  };
  const chosenMembers = avail.filter((m) => selected.includes(m.id));
  const visCount = chosenMembers.filter(memberVision).length;
  const txtCount = chosenMembers.length - visCount;

  const addImages = async (fileList) => {
    for (const f of Array.from(fileList || [])) {
      if (!f.type?.startsWith("image/") || f.size > 8 * 1024 * 1024) continue;
      const body = await readDataUrl(f);
      setImages((old) => [...old, { name: f.name || "screenshot.png", body }].slice(0, 4));
    }
  };

  const launch = async () => {
    if (!selected.length || submitting) return;
    setSubmitting(true);
    try {
      await call("startVerify", {
        roomId: room.id,
        memberIds: selected,
        planPath: planPath.startsWith("msg:") ? "" : planPath,
        planText: messages.find(m => "msg:"+m.id === planPath)?.text,
        harnessLog,
        allowAutoTest,
        attachments: images,
      });
      say("已发起 Harness 独立验收");
      close();
    } catch {
      setSubmitting(false);
    }
  };

  return (
    <div style={{ display: "grid", gap: 12 }}>
      <div className="storageBox" style={{ margin: 0 }}>
        <div className="row">
          <ShieldCheck size={16} color="var(--blue)" />
          <b className="grow">工作区变更快照（纯只读采集）</b>
          {info?.bound && <small className="muted">{info.summary}</small>}
        </div>
        {loading ? (
          <small className="muted">正在扫描绑定目录变更与已保存方案…</small>
        ) : failed ? <small>读取失败，请检查会话绑定目录后重试。</small> : !info?.bound ? (
          <small className="muted">当前群未绑定项目目录，可先发 `/bind 目录` 绑定，或仅基于下方粘贴日志/截图验收。</small>
        ) : (
          <pre style={{ maxHeight: 110, overflow: "auto", margin: 0, fontSize: 12, padding: 8, background: "var(--soft)", borderRadius: 7 }}>
            {info.status || "（工作区干净，无未提交改动；AI 仍可结合只读工具核对已提交代码）"}
          </pre>
        )}
      </div>

      <label style={{ fontSize: 13 }}>
        验收基准方案（docs/plans/*.md）
        <select
          style={{ width: "100%", marginTop: 5 }}
          value={planPath}
          onChange={(e) => setPlanPath(e.target.value)}
        >
          <option value="">不附带方案文件（直接结合群聊历史验收）</option>
          {messages.filter(m => m.roomId === room.id && !m.revoked && m.text && !m.verify).slice(-30).reverse().map(m => <option key={m.id} value={"msg:"+m.id}>群消息 · {m.text.slice(0,55)}</option>)}
          {(info?.plans || []).map((p) => (
            <option key={p.path} value={p.path}>
              {p.name}
            </option>
          ))}
        </select>
      </label>

      <div style={{ fontSize: 13 }}>
        <div style={{ marginBottom: 6 }}>参与验收的参谋成员（已标明视觉多模态能力）</div>
        <div className="row wrap" style={{ gap: 8 }}>
          {avail.map((m) => {
            const vis = memberVision(m);
            const on = selected.includes(m.id);
            return (
              <label key={m.id} className="verifyChip">
                <input
                  type="checkbox"
                  checked={on}
                  onChange={(e) =>
                    setSelected((old) =>
                      e.target.checked ? [...old, m.id] : old.filter((id) => id !== m.id),
                    )
                  }
                />
                <span>{m.name}</span>
                <small className={vis ? "tagVis" : "tagTxt"}>
                  {vis ? <><Eye size={11} /> 视觉</> : "纯文本"}
                </small>
              </label>
            );
          })}
          {!avail.length && <span className="muted">暂无可用 AI 成员</span>}
        </div>
      </div>

      <label className="row" style={{ fontSize: 13, cursor: "pointer" }}>
        <input
          type="checkbox"
          checked={allowAutoTest}
          onChange={(e) => setAllowAutoTest(e.target.checked)}
        />
        <span>允许要求 AI 编写自动化验收测试脚本（有完全权限的成员可直接运行并汇报结果）</span>
      </label>

      <label style={{ fontSize: 13 }}>
        Harness 汇报 / 测试输出日志（可选）
        <textarea
          rows={3}
          style={{ width: "100%", marginTop: 5 }}
          value={harnessLog}
          onChange={(e) => setHarnessLog(e.target.value)}
          onPaste={(e) => {
            if (e.clipboardData.files?.length) {
              e.preventDefault();
              addImages(e.clipboardData.files);
            }
          }}
          placeholder="可粘贴 Antigravity / Codex / DSH 的完工总结或测试输出（也可直接 Ctrl+V 粘贴截图）…"
        />
      </label>

      <div className="row wrap" style={{ gap: 8 }}>
        <label className="link" style={{ display: "inline-flex", alignItems: "center", gap: 5, cursor: "pointer", fontSize: 13 }}>
          <ImagePlus size={15} /> 添加验收截图（最多 4 张）
          <input
            hidden
            type="file"
            accept="image/*"
            multiple
            onChange={(e) => {
              addImages(e.target.files);
              e.target.value = "";
            }}
          />
        </label>
        {images.map((img, i) => (
          <span key={i} className="verifyImgTag row">
            <img src={img.body} height={22} style={{ borderRadius: 4 }} />
            <small>{img.name}</small>
            <button type="button" onClick={() => setImages((old) => old.filter((_, idx) => idx !== i))}>
              <X size={12} />
            </button>
          </span>
        ))}
      </div>

      {images.length > 0 && visCount === 0 && (
        <div className="row verifyWarn">
          <AlertTriangle size={15} />
          <span>
            当前所选成员均为<b>纯文本模型</b>，无法直接查看截图；建议补充文字现象，或加选一位带「视觉」标识的成员。
          </span>
        </div>
      )}
      {images.length > 0 && visCount > 0 && txtCount > 0 && (
        <div className="row verifyOk">
          <CheckCircle2 size={15} />
          <span>
            已启用<b>视觉中继模式</b>：将先由支持视觉的成员看图输出客观《视觉核查事实摘要》，再交纯文本成员联合审代码。
          </span>
        </div>
      )}

      <div className="row">
        <span className="grow" />
        <button type="button" onClick={close}>取消</button>
        <button
          type="button"
          className="primary"
          disabled={failed || loading || !selected.length || submitting}
          onClick={launch}
        >
          <FileCheck2 size={15} /> {submitting ? "正在发起…" : `发起独立验收（${selected.length} 位）`}
        </button>
      </div>
    </div>
  );
}
