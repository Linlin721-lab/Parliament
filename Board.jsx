import React, { useState } from "react";
import { ChevronLeft, Plus, Play, Check, History, Square } from "lucide-react";
const css = `
.pBoard{font-size:13px;line-height:1.6;overflow-wrap:anywhere}
.pBoard .pbColumns{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,184px),1fr));gap:10px;margin-top:14px}
.pBoard .pbColumn{background:var(--soft);padding:10px;border-radius:10px;min-width:0}
.pBoard .pbTask{background:var(--bg);border:1px solid var(--line);border-radius:8px;padding:10px;margin-top:10px}
.pBoard .pbTitle{color:var(--text);display:block;text-align:left;font-weight:600;padding:0;white-space:pre-wrap;line-height:1.5;width:100%;height:auto;border:0;background:none;overflow-wrap:anywhere}
.pBoard .pbTitle:hover{color:var(--blue)}
.pBoard .pbTask small{display:block;font-size:12px;color:var(--muted);margin:4px 0}
.pBoard .pbTask button:not(.pbTitle){font-size:12px;padding:3px 6px;height:auto}
.pBoard .pbForm{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,204px),1fr));gap:10px;margin:15px 0}
.pBoard label{display:grid;gap:4px;color:var(--muted);min-width:0}
.pBoard :is(input,select,textarea){width:100%;min-width:0;box-sizing:border-box}
.pBoard .pbWide{grid-column:1/-1}
.pBoard progress{width:100%;accent-color:var(--blue);height:6px}
.pBoard .pbLog{padding:7px 0;border-bottom:1px solid var(--line)}
.pBoard .row{flex-wrap:wrap}
`;
const columns = ["待办", "进行中", "待验收", "已验收"];
const statuses = [
  ...columns,
  "已定时",
  "已送达",
  "中断待重试",
  "失败",
  "已取消",
];
const ranks = ["低", "普通", "高", "紧急"];
function hasCycle(tasks, draft, field) {
  let cursor = draft[field];
  const seen = new Set([draft.id]);
  while (cursor) {
    if (seen.has(cursor)) return true;
    seen.add(cursor);
    cursor = tasks.find((t) => t.id === cursor)?.[field];
  }
  return false;
}
export default function Board({ room, state, call }) {
  const [draft, edit] = useState(null);
  const [filter, query] = useState("");
  const [logs, toggle] = useState(false);
  const [busy, setBusy] = useState(false);
  const tasks = state.tasks.filter((t) => t.roomId === room.id);
  const people = state.members.filter(
    (m) => !m.deleted && room.members.includes(m.id),
  );
  const member = (id) =>
    state.members.find((m) => m.id === id)?.name || id || "未指派";
  const task = (id) => tasks.find((t) => t.id === id);
  const active = (id) =>
    state.active.filter((x) => x.roomId === room.id && x.taskId === id);
  const visible = tasks
    .filter((t) =>
      [t.title, member(t.owner), t.state]
        .join(" ")
        .toLowerCase()
        .includes(filter.trim().toLowerCase()),
    )
    .sort((a, b) => (b.priority ?? 1) - (a.priority ?? 1));
  const create = (parent) =>
    edit({ title: "", state: "待办", priority: 1, progress: 0, parent });
  const cycle =
    draft && ["parent", "depends"].some((key) => hasCycle(tasks, draft, key));
  const stale = draft?.id && draft.time !== task(draft.id)?.time;
  const blocked = (t) => t.depends && task(t.depends)?.state !== "已验收";
  async function act(action, p) {
    if (busy) return;
    setBusy(true);
    try {
      await call(action, { roomId: room.id, ...p });
      if (action === "task") edit(null);
    } catch {
    } finally {
      setBusy(false);
    }
  }
  const field = (key) => ({
    value: draft[key] ?? "",
    onChange: (e) =>
      edit({
        ...draft,
        [key]: ["priority", "progress"].includes(key)
          ? Number(e.target.value)
          : e.target.value,
      }),
  });
  const history = state.logs.filter(
    (l) =>
      !draft ||
      (l.taskId
        ? l.taskId === draft.id
        : l.text.includes(" · " + draft.title + " · ")),
  );
  const logView = (
    <div>
      <p className="muted">
        当前会话最近 200 条事件{draft ? "中的相关记录" : ""}
      </p>
      {!history.length && <p>暂无记录</p>}
      {history.map((l) => (
        <div key={l.id} className="pbLog">
          <span className="muted">{new Date(l.time).toLocaleString()}　</span>
          {l.text}
        </div>
      ))}
    </div>
  );
  return (
    <div className="pBoard">
      <style>{css}</style>
      {draft ? (
        <>
          <div className="row">
            <button onClick={() => edit(null)}>
              <ChevronLeft size={15} />
              返回
            </button>
            <b className="grow">{draft.id ? "编辑任务" : "新建任务"}</b>
            <button
              className="primary"
              disabled={
                busy ||
                !draft.title.trim() ||
                cycle ||
                stale ||
                draft.progress < 0 ||
                draft.progress > 100
              }
              onClick={() => act("task", draft)}
            >
              保存
            </button>
          </div>
          {cycle && <p role="alert">任务关系形成循环，请重新选择。</p>}
          {stale && <p role="alert">此任务刚刚有更新，请返回后重新打开。</p>}
          <div className="pbForm">
            <label className="pbWide">
              任务说明
              <textarea rows="2" autoFocus {...field("title")} />
            </label>
            <label>
              负责人
              <select {...field("owner")}>
                <option value="">未指派</option>
                {people.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} · @{m.handle}
                  </option>
                ))}
              </select>
            </label>
            <label>
              优先级
              <select {...field("priority")}>
                {ranks.map((r, i) => (
                  <option key={i} value={i}>
                    {r}
                  </option>
                ))}
              </select>
            </label>
            <label className="pbWide">
              执行方式
              <select
                disabled={
                  !!draft.id &&
                  draft.state !== "已定时" &&
                  draft.state !== "待办"
                }
                value={
                  draft.state === "已定时"
                    ? draft.reminder
                      ? "reminder"
                      : "later"
                    : "manual"
                }
                onChange={(e) =>
                  edit({
                    ...draft,
                    state: e.target.value === "manual" ? "待办" : "已定时",
                    reminder: e.target.value === "reminder",
                    runAt: e.target.value === "manual" ? null : draft.runAt,
                  })
                }
              >
                <option value="manual">手动执行</option>
                <option value="later">定时执行 · 使用模型</option>
                <option value="reminder">定时提醒 · 不调用模型</option>
              </select>
            </label>
            {draft.state === "已定时" && (
              <label className="pbWide">
                本地时间 · 保存后生效
                <input
                  type="datetime-local"
                  step="1"
                  value={
                    draft.runAt
                      ? new Date(
                          draft.runAt -
                            new Date(draft.runAt).getTimezoneOffset() * 60000,
                        )
                          .toISOString()
                          .slice(0, 19)
                      : ""
                  }
                  onChange={(e) =>
                    edit({
                      ...draft,
                      runAt: Date.parse(e.target.value) || null,
                    })
                  }
                />
              </label>
            )}
            <label>
              截止日期
              <input type="date" {...field("due")} />
            </label>
            <label>
              状态
              <select
                disabled={draft.state === "已定时" || draft.reminder}
                {...field("state")}
              >
                {statuses
                  .filter(
                    (s) =>
                      s === draft.state || !["已定时", "已送达"].includes(s),
                  )
                  .map((s) => (
                    <option key={s}>{s}</option>
                  ))}
              </select>
            </label>
            <label>
              进度 (%)
              <input type="number" min="0" max="100" {...field("progress")} />
            </label>
            {["parent", "depends"].map((key, i) => (
              <label key={key}>
                {i ? "前置任务（验收后执行）" : "父任务"}
                <select {...field(key)}>
                  <option value="">无</option>
                  {tasks
                    .filter((t) => t.id !== draft.id)
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title.slice(0, 80)}
                      </option>
                    ))}
                </select>
              </label>
            ))}
            <label className="pbWide">
              任务记忆与验收要求
              <textarea rows="4" {...field("memory")} />
            </label>
          </div>
          {draft.id && (
            <details>
              <summary>任务历史</summary>
              {logView}
            </details>
          )}
        </>
      ) : (
        <>
          <div className="row">
            <button onClick={() => toggle(!logs)}>
              {logs ? <ChevronLeft size={15} /> : <History size={15} />}
              {logs ? "返回看板" : "执行日志"}
            </button>
            {!logs && (
              <>
                <div className="grow">
                  <input
                    placeholder="搜索任务、状态或负责人"
                    value={filter}
                    onChange={(e) => query(e.target.value)}
                  />
                </div>
                <button className="primary" onClick={() => create("")}>
                  <Plus size={15} />
                  新建任务
                </button>
              </>
            )}
          </div>
          <small className="muted">
            后台执行会在本会话汇报进展和结果。定时任务在议会运行时触发，退出期间到期的项目将在下次启动补发或执行。
          </small>
          {logs ? (
            logView
          ) : (
            <div className="pbColumns">
              {columns.map((c) => {
                const cards = visible.filter(
                  (t) =>
                    (t.state === "已送达"
                      ? "已验收"
                      : columns.includes(t.state)
                        ? t.state
                        : "待办") === c,
                );
                return (
                  <section key={c} className="pbColumn">
                    <b>
                      {c}　<span className="muted">{cards.length}</span>
                    </b>
                    {cards.map((t) => {
                      const live = active(t.id);
                      return (
                        <article key={t.id} className="pbTask">
                          {t.parent && (
                            <small>
                              ↳ {task(t.parent)?.title.slice(0, 32)}
                            </small>
                          )}
                          <button className="pbTitle" onClick={() => edit(t)}>
                            {t.title.slice(0, 160)}
                            {t.title.length > 160 ? "…" : ""}
                          </button>
                          <small>
                            {member(t.owner)} · {ranks[t.priority ?? 1]}
                            {t.due && " · " + t.due}
                          </small>
                          <small>
                            {live.length
                              ? live
                                  .map((x) => member(x.id) + " " + x.status)
                                  .join(" / ")
                              : t.state}
                            {t.progress != null && " · " + t.progress + "%"}
                          </small>
                          {t.runAt && (
                            <small>
                              {t.reminder ? "提醒" : "自动执行"} ·{" "}
                              {new Date(t.runAt).toLocaleString("zh-CN")}
                            </small>
                          )}
                          {t.progress != null && (
                            <progress value={t.progress} max="100" />
                          )}
                          {blocked(t) && (
                            <small>
                              等待验收 · {task(t.depends)?.title.slice(0, 32)}
                            </small>
                          )}
                          <div className="row">
                            {live.length || t.state === "已定时" ? (
                              <button
                                className="danger"
                                disabled={busy}
                                onClick={() => act("cancelTask", { id: t.id })}
                              >
                                <Square size={12} />
                                {live.length ? "停止任务" : "取消定时"}
                              </button>
                            ) : t.state === "待验收" ? (
                              <button
                                disabled={busy}
                                onClick={() =>
                                  act("task", {
                                    id: t.id,
                                    title: t.title,
                                    state: "已验收",
                                    progress: 100,
                                  })
                                }
                              >
                                <Check size={13} />
                                验收
                              </button>
                            ) : (
                              !t.reminder &&
                              !["已验收", "已取消", "已送达"].includes(
                                t.state,
                              ) && (
                                <button
                                  disabled={busy || !t.owner || blocked(t)}
                                  onClick={() => act("dispatch", { id: t.id })}
                                >
                                  <Play size={12} />
                                  {t.state === "待办" ? "执行" : "重试"}
                                </button>
                              )
                            )}
                            <button onClick={() => create(t.id)}>
                              ＋子任务
                            </button>
                          </div>
                        </article>
                      );
                    })}
                  </section>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
}
