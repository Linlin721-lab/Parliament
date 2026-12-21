import React, { useMemo, useState } from "react";
const css = `
.pUsage{font-size:13px;color:var(--text);line-height:1.6}
.pUsage .row{flex-wrap:wrap;margin:10px 0}
.pUsage select{min-width:0;max-width:170px;font-size:12px}
.pUsage .puGrid{overflow:auto;max-height:36vh}
.pUsage table{border-collapse:collapse;width:100%;font-variant-numeric:tabular-nums;white-space:nowrap;font-size:12px}
.pUsage td,.pUsage th{text-align:right;padding:8px 9px;border-bottom:1px solid var(--line)}
.pUsage th{position:sticky;top:0;z-index:1;color:var(--muted);background:var(--soft);font-weight:500}
.pUsage td:first-child,.pUsage th:first-child{text-align:left}
.pUsage .puChart{display:flex;align-items:flex-end;gap:6px;height:136px;margin:12px 0;border-bottom:1px solid var(--line)}
.pUsage .puBar{display:flex;flex:1;align-items:center;flex-direction:column;justify-content:flex-end;height:100%;min-width:0;gap:3px;font-size:11px;color:var(--muted)}
.pUsage .puBar div{background:var(--blue);width:min(32px,80%);border-radius:4px 4px 0 0;opacity:.77}
.pUsage .puBar:hover div{opacity:1}
.pUsage .puBar span{max-width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pUsage .puHint{color:var(--muted);font-size:12px}
.pUsage .puTitle{display:flex;gap:6px;align-items:baseline;flex-wrap:wrap}
.pUsage strong{font-size:17px;margin-right:10px;font-weight:600}
`;
const dims = {
  account: "账号",
  member: "成员",
  roomId: "会话",
  taskId: "任务",
  model: "模型",
};
const metrics = {
  tokens: "总 Token",
  input: "输入",
  output: "输出",
  cached: "缓存读",
  write: "缓存写",
  api: "API 估算",
  sub: "订阅等效",
  count: "调用",
};
const value = (c, k) => {
  if (k === "count") return 1;
  if (k === "tokens")
    return Number.isFinite(c.usage?.input) && Number.isFinite(c.usage?.output)
      ? c.usage.input + c.usage.output
      : null;
  if (k === "api" || k === "sub")
    return ["codex", "antigravity", "geminiWeb"].includes(c.provider) === (k === "sub")
      ? c.cost
      : undefined;
  return c.usage?.[k] ?? null;
};
function sum(rows, k) {
  let total = 0,
    n = 0,
    missing = 0;
  for (const c of rows) {
    const v = value(c, k);
    if (Number.isFinite(v)) {
      total += v;
      n++;
    } else if (
      v !== undefined ||
      ((k === "api" || k === "sub") &&
        ["codex", "antigravity", "geminiWeb"].includes(c.provider) === (k === "sub"))
    )
      missing++;
  }
  return { number: n ? total : null, missing };
}
function format({ number, missing }, key, short = false) {
  if (number === null) return missing ? "未知" : "—";
  const cash = key === "api" || key === "sub";
  const label = cash
    ? number > 0 && number < 0.0001
      ? "<¥0.0001"
      : "¥" + Number(number.toFixed(4))
    : short && number >= 10000
      ? +(number / 10000).toFixed(1) + "万"
      : number.toLocaleString();
  return label + (missing ? "*" : "");
}
function local(d) {
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
}
function trend(rows, period, metric, end) {
  const anchor = new Date(end + "T00:00");
  if (period === "月") anchor.setDate(1);
  if (period === "周")
    anchor.setDate(anchor.getDate() - ((anchor.getDay() + 6) % 7));
  const buckets = [];
  for (let i = 0; i < 12; i++) {
    const begin = new Date(anchor);
    if (period === "月") begin.setMonth(begin.getMonth() - i);
    else begin.setDate(begin.getDate() - i * (period === "周" ? 7 : 1));
    buckets.unshift({ begin: +begin, label: local(begin), rows: [] });
  }
  for (const c of rows)
    buckets.findLast((b) => c.time >= b.begin)?.rows.push(c);
  return buckets.map((b) => ({ ...b, amount: sum(b.rows, metric) }));
}
const fields = ["input", "output", "cached", "write", "api", "sub"];
export default function Usage({ room, state, call, say }) {
  const [filters, update] = useState({});
  const [period, interval] = useState("日");
  const [metric, choose] = useState("tokens");
  const [group, setGroup] = useState("account");
  const [start, from] = useState("");
  const [end, to] = useState("");
  const [page, setPage] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const calls = state.calls;
  const pricingMeta = state.pricing;
  const syncPrices = async (applyAccounts = false) => {
    if (syncing || !call) return;
    setSyncing(true);
    try {
      const res = await call("syncPricing", {
        applyAccounts,
        backfillCalls: true,
      });
      say?.(
        `已同步 ${res.count} 个模型定价` +
          (res.updatedAccounts ? `，填充 ${res.updatedAccounts} 个账号单价` : "") +
          (res.backfilled ? `，补算 ${res.backfilled} 条历史费用` : ""),
      );
    } finally {
      setSyncing(false);
    }
  };
  const lookup = useMemo(
    () =>
      Object.fromEntries(
        Object.entries({
          account: state.accounts,
          member: state.members,
          roomId: state.rooms,
          taskId: state.tasks,
        }).map(([k, items]) => [
          k,
          new Map(items.map((x) => [x.id, x.name || x.title])),
        ]),
      ),
    [state.accounts, state.members, state.rooms, state.tasks],
  );
  const label = (key, id) =>
    !id || id === "-"
      ? "未关联"
      : key === "model"
        ? id
        : (lookup[key]?.get(id) || dims[key]).slice(0, 26) +
          " · " +
          id.slice(0, 6);
  const rows = useMemo(
    () =>
      calls.filter(
        (c) =>
          (!start || c.time >= +new Date(start + "T00:00")) &&
          (!end || c.time <= +new Date(end + "T23:59:59.999")) &&
          Object.entries(filters).every(([k, v]) => !v || (c[k] || "-") === v),
      ),
    [calls, filters, start, end],
  );
  const buckets = trend(rows, period, metric, end || local(new Date()));
  const max = Math.max(0, ...buckets.map((b) => b.amount.number ?? 0));
  const groups =
    group === "history"
      ? rows
      : Object.entries(Object.groupBy(rows, (c) => c[group] || "-"))
          .map(([id, items]) => ({ id, items }))
          .sort((a, b) => b.items.length - a.items.length);
  const show = groups.slice(page * 30, page * 30 + 30);
  return (
    <div className="pUsage">
      <style>{css}</style>
      <div className="row">
        {Object.entries(dims).map(([k, title]) => (
          <select
            key={k}
            aria-label={title}
            value={filters[k] || ""}
            onChange={(e) => {
              update({ ...filters, [k]: e.target.value });
              setPage(0);
            }}
          >
            <option value="">全部{title}</option>
            {[...new Set(calls.map((c) => c[k] || "-"))].map((id) => (
              <option key={id} value={id}>
                {label(k, id)}
              </option>
            ))}
          </select>
        ))}
      </div>
      <div className="row">
        <input
          aria-label="起始日"
          type="date"
          value={start}
          max={end}
          onChange={(e) => {
            from(e.target.value);
            setPage(0);
          }}
        />
        至
        <input
          aria-label="截止日"
          type="date"
          value={end}
          min={start}
          onChange={(e) => {
            to(e.target.value);
            setPage(0);
          }}
        />
        <button
          onClick={() => {
            update({ roomId: room.id });
            setPage(0);
          }}
        >
          仅当前会话
        </button>
        <button
          onClick={() => {
            update({});
            from("");
            to("");
            setPage(0);
          }}
        >
          重置
        </button>
        <span className="grow" />
        <button
          disabled={syncing}
          title="在线拉取最新公开 API 定价并自动补算历史未估价记录"
          onClick={() => syncPrices(true)}
        >
          {syncing ? "正在同步定价…" : "同步参考定价并补算"}
        </button>
      </div>
      {pricingMeta && (
        <div className="puHint" style={{ marginTop: -4, marginBottom: 6 }}>
          定价库：{pricingMeta.source}（{pricingMeta.count} 个模型
          {pricingMeta.updatedAt
            ? " · " + new Date(pricingMeta.updatedAt).toLocaleString("zh-CN")
            : ""}
          ）
        </div>
      )}
      <div className="puTitle">
        调用<strong>{rows.length}</strong>
        {["tokens", "api", "sub"].map((k) => (
          <React.Fragment key={k}>
            {metrics[k]}
            <strong>{format(sum(rows, k), k)}</strong>
          </React.Fragment>
        ))}
      </div>
      <div className="row">
        <select
          aria-label="趋势指标"
          value={metric}
          onChange={(e) => choose(e.target.value)}
        >
          {Object.entries(metrics).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <span className="grow puHint">
          截至 {end || "今天"} 的 12 个自然{period}{" "}
          {period === "周" ? "（周一开始）" : ""}
        </span>
        {["日", "周", "月"].map((p) => (
          <button
            key={p}
            className={period === p ? "primary" : ""}
            onClick={() => interval(p)}
          >
            {p}
          </button>
        ))}
      </div>
      {rows.length ? (
        <div className="puChart">
          {buckets.map((b) => (
            <div
              className="puBar"
              key={b.label}
              title={
                b.label +
                " · " +
                metrics[metric] +
                " " +
                format(b.amount, metric) +
                " · " +
                b.rows.length +
                " 次调用"
              }
            >
              <span>{format(b.amount, metric, true)}</span>
              <div
                style={{
                  height: max ? ((b.amount.number || 0) * 70) / max + "%" : 0,
                }}
              />
              <span>
                {period === "月" ? b.label.slice(2, 7) : b.label.slice(5)}
              </span>
            </div>
          ))}
        </div>
      ) : (
        <p className="muted">当前范围没有调用记录</p>
      )}
      <div className="row">
        <select
          aria-label="汇总方式"
          value={group}
          onChange={(e) => {
            setGroup(e.target.value);
            setPage(0);
          }}
        >
          {Object.entries(dims).map(([k, v]) => (
            <option key={k} value={k}>
              按{v}汇总
            </option>
          ))}
          <option value="history">调用历史</option>
        </select>
        <span className="grow puHint">
          {groups.length} 条 · 第 {page + 1} 页
        </span>
        <button disabled={!page} onClick={() => setPage(page - 1)}>
          上一页
        </button>
        <button
          disabled={page * 30 + 30 >= groups.length}
          onClick={() => setPage(page + 1)}
        >
          下一页
        </button>
      </div>
      {!!show.length && (
        <div className="puGrid">
          <table>
            <thead>
              <tr>
                {group === "history" ? (
                  <>
                    <th>时间 / 模型</th>
                    <th>账号 / 成员</th>
                    <th>状态</th>
                  </>
                ) : (
                  <>
                    <th>{dims[group]}</th>
                    <th>次数</th>
                  </>
                )}
                {fields.map((k) => (
                  <th key={k}>{metrics[k]}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {show.map((g) => (
                <tr key={g.id}>
                  {group === "history" ? (
                    <>
                      <td title={g.id}>
                        {new Date(g.time).toLocaleString()}
                        <br />
                        {g.model}
                      </td>
                      <td
                        title={
                          label("roomId", g.roomId) +
                          " / " +
                          label("taskId", g.taskId)
                        }
                      >
                        {label("account", g.account)}
                        <br />
                        {label("member", g.member)}
                      </td>
                      <td>{g.state}</td>
                    </>
                  ) : (
                    <>
                      <td title={g.id}>{label(group, g.id)}</td>
                      <td>{g.items.length}</td>
                    </>
                  )}
                  {fields.map((k) => {
                    const n = sum(g.items || [g], k);
                    return (
                      <td key={k} title={n.missing + " 条未知"}>
                        {format(n, k)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="puHint">
        当前统计基于最近 {calls.length.toLocaleString()} 条调用（上限
        10,000）。输入含缓存读取。* 仅合计已知部分，—
        表示无适用记录。人民币估算优先使用账号单价，缺失时按模型参考价计算，历史补算采用同步时价格。Codex 与
        Antigravity 为订阅等效值，API 实际账单与订阅剩余额度均不从此处推算。
      </p>
    </div>
  );
}
