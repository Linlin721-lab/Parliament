import React, { useEffect, useState, useRef } from "react";
import {
  ArrowLeft,
  Folder,
  FileText,
  RefreshCw,
  History,
  FolderOpen,
  ChevronRight,
  Undo2,
  Check,
  X,
} from "lucide-react";
import hljs from "highlight.js/lib/common";

function Code({ name, text }) {
  const html = React.useMemo(() => {
    const language = name.split(".").pop().toLowerCase();
    if (!text || text.length > 64000 || !hljs.getLanguage(language))
      return null;
    return hljs.highlight(text, { language, ignoreIllegals: true }).value;
  }, [name, text]);
  if (html === null)
    return <pre className="pfChange">{text || "（空文件）"}</pre>;
  return (
    <pre className="pfChange">
      <code dangerouslySetInnerHTML={{ __html: html }} />
    </pre>
  );
}

const labels = {
  pending: "待审批",
  writing: "写入中",
  applied: "已应用",
  conflict: "冲突",
  rejected: "已拒绝",
  interrupted: "写入中断",
};
const css = `
.pFiles{color:var(--text);font-size:13px;overflow-wrap:anywhere;line-height:1.6;min-width:0}
.pFiles .pfRow{display:flex;align-items:center;gap:5px;flex-wrap:wrap;margin:6px 0}
.pFiles button,.pFiles select{font:inherit;color:inherit;display:inline-flex;align-items:center;gap:6px;background:transparent;border:1px solid var(--line);border-radius:6px;padding:5px 8px;cursor:pointer;max-width:100%;text-align:left;height:auto}
.pFiles select,.pFiles option{background:var(--bg);color:var(--text)}
.pFiles button svg{flex-shrink:0;width:16px;height:16px}
.pFiles button:hover,.pFiles button.pfActive{color:var(--blue);background:color-mix(in srgb,var(--blue) 9%,transparent)}
.pFiles .pfEntry{width:100%;border:0;display:flex;padding:7px 6px;white-space:normal;overflow-wrap:anywhere}
.pFiles .pfEntry .pfLabel{flex:1;text-align:left;min-width:0}
.pFiles .pfDim{color:var(--muted);font-size:12px}
.pFiles .pfWarn{color:#e2695f}
.pFiles .pfChange{white-space:pre-wrap;overflow-wrap:anywhere;font:12px/1.6 Consolas,monospace;tab-size:2;overflow:auto;max-height:55vh;background:color-mix(in srgb,var(--muted) 6%,transparent);padding:8px;margin:8px 0;border:1px solid var(--line);border-radius:6px}
.pFiles .pfChange>span{display:block}
.pFiles .pfChange .hljs-keyword{color:#986cdd}
.pFiles .pfChange .hljs-string{color:#299468}
.pFiles .pfChange .hljs-comment{color:var(--muted)}
.pFiles .pfChange .hljs-title,.pFiles .pfChange .hljs-number{color:var(--blue)}
.pFiles .pfGreen{background:#20be7025}
.pFiles .pfRed{background:#e85c5325}
`;

export default function Files({ room, call, refresh }) {
  return (
    <Panel
      key={JSON.stringify([room.id, room.roots])}
      room={room}
      call={call}
      refresh={refresh}
    />
  );
}
function Panel({ room, call, refresh }) {
  const roots = room.roots || [];
  const [root, setRoot] = useState(0);
  const [path, setPath] = useState("");
  const [file, setFile] = useState("");
  const [history, setHistory] = useState(false);
  const [id, setId] = useState("");
  const [page, setPage] = useState(0);
  const [response, setData] = useState();
  const [error, setError] = useState("");
  const [tick, setTick] = useState(0);
  const [busy, setBusy] = useState(false);
  const bridge = useRef(call);
  bridge.current = call;
  const request = (action, p = {}) =>
    bridge.current("files." + action, { roomId: room.id, ...p });
  const reload = () => setTick((n) => n + 1);
  const browse = () => {
    setFile("");
    setId("");
    setHistory(false);
  };
  const records = () => {
    setId("");
    setHistory(true);
  };
  const revision = history ? refresh : 0;
  const location = JSON.stringify([root, path, file, history, id, page, tick]);
  const same = response?.location === location;
  const data = same ? response.result : undefined;
  useEffect(() => {
    let live = true;
    setError("");
    if (!history && !roots.length) return;
    const timer = setTimeout(
      async () => {
        try {
          const result = await (history
            ? id
              ? request("diff", { id })
              : request("history", { offset: page * 200 })
            : request(file ? "read" : "list", { root, path: file || path }));
          if (live) {
            setData({ location, result });
          }
        } catch (e) {
          if (live) setError(e.message);
        }
      },
      same ? 350 : 0,
    );
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [root, path, file, history, id, page, tick, revision]);
  async function decide(action, side) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await request(action, { id, side });
      if (action === "restore") setId(result.id);
      else records();
      reload();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  const folder = path.split("/").slice(0, -1).join("/");
  const open = (e) => {
    const target = [path, e.name].filter(Boolean).join("/");
    if (e.dir) setPath(target);
    else setFile(target);
  };
  return (
    <div className="pFiles">
      <style>{css}</style>
      <div className="pfRow">
        <button className={history ? "" : "pfActive"} onClick={browse}>
          <FolderOpen />
          浏览
        </button>
        <button className={history ? "pfActive" : ""} onClick={records}>
          <History />
          变更审批
        </button>
        <button title="刷新文件" onClick={reload}>
          <RefreshCw />
        </button>
      </div>
      {!history &&
        (roots.length === 0 ? (
          <p className="pfDim">先在会话设置中绑定项目目录。</p>
        ) : (
          <>
            <select
              value={root}
              aria-label="项目目录"
              onChange={(e) => {
                setRoot(+e.target.value);
                setFile("");
                setPath("");
              }}
            >
              {roots.map((r, i) => (
                <option key={i} value={i}>
                  {r}
                </option>
              ))}
            </select>
            <div className="pfRow">
              {(file || path) && (
                <button
                  title="上一级"
                  onClick={() => (file ? setFile("") : setPath(folder))}
                >
                  <ArrowLeft />
                </button>
              )}
              <span className="pfDim">{file || path || "根目录"}</span>
            </div>
            {file
              ? data?.content !== undefined && (
                  <Code name={file} text={data.content} />
                )
              : data?.entries?.map((e) => (
                  <button
                    key={e.name}
                    className="pfEntry"
                    onClick={() => open(e)}
                  >
                    {e.dir ? <Folder color="var(--blue)" /> : <FileText />}
                    <span className="pfLabel">{e.name}</span>
                    {e.dir && <ChevronRight />}
                  </button>
                ))}
            {!file && data?.entries?.length === 0 && (
              <span className="pfDim">没有可浏览的文件</span>
            )}
            {data?.truncated && <p className="pfDim">仅显示前 500 项</p>}
          </>
        ))}
      {history && !id && Array.isArray(data) && (
        <>
          {data.length === 0 && (
            <p className="pfDim">
              这里会显示成员提交的变更，批准后才写入项目。
            </p>
          )}
          {data.map((x) => (
            <button key={x.id} className="pfEntry" onClick={() => setId(x.id)}>
              <span className="pfLabel">
                <span
                  style={{
                    color:
                      x.state === "pending" ? "var(--blue)" : "var(--muted)",
                  }}
                >
                  {labels[x.state]} ·{" "}
                  {x.removed ? "删除" : x.added ? "新增" : "修改"}
                </span>{" "}
                {x.path}
                <br />
                <span className="pfDim">
                  {new Date(x.created).toLocaleString()} · {x.author || "我"}
                </span>
              </span>
              <ChevronRight />
            </button>
          ))}
          {page > 0 && (
            <button onClick={() => setPage(page - 1)}>上一页</button>
          )}
          {data.length === 200 && (
            <button onClick={() => setPage(page + 1)}>下一页</button>
          )}
        </>
      )}
      {history && id && (
        <>
          <button onClick={records}>
            <ArrowLeft />
            全部变更
          </button>
          {data?.id === id && (
            <>
              <p>
                {data.removed ? "删除" : data.added ? "新增" : "修改"} ·{" "}
                {data.path} · {labels[data.state]}
                <br />
                <span className="pfDim">
                  {data.root}
                  <br />
                  {data.author || "我"} ·{" "}
                  {new Date(data.created).toLocaleString()}
                </span>
              </p>
              {data.note && <p>{data.note}</p>}
              <pre className="pfChange">
                {data.changes.map((part, i) => (
                  <span
                    key={i}
                    className={
                      part.added ? "pfGreen" : part.removed ? "pfRed" : ""
                    }
                  >
                    {part.added ? "+ " : part.removed ? "− " : "  "}
                    {part.value}
                  </span>
                ))}
              </pre>
              {data.state === "pending" && (
                <div className="pfRow">
                  <button
                    disabled={busy}
                    className={data.removed ? "pfWarn" : "pfActive"}
                    onClick={() => decide("approve")}
                  >
                    <Check />
                    {data.removed ? "批准删除文件" : "批准写入"}
                  </button>
                  <button disabled={busy} onClick={() => decide("reject")}>
                    <X />
                    拒绝
                  </button>
                </div>
              )}
              {["applied", "interrupted"].includes(data.state) && (
                <div className="pfRow">
                  <button
                    disabled={busy}
                    onClick={() => decide("restore", "before")}
                  >
                    <Undo2 />
                    提议撤销
                  </button>
                  <button
                    disabled={busy}
                    onClick={() => decide("restore", "after")}
                  >
                    提议恢复此版
                  </button>
                </div>
              )}
            </>
          )}
        </>
      )}
      {error && (
        <p className="pfWarn" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
