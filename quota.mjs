export function agyPools(groups) {
  return groups.map(g => ({
    name: g.name,
    windows: g.buckets.map(b => ({
      windowDurationMins: ({ "5h": 300, weekly: 10080 })[b.window],
      remaining: Number.isFinite(b.remaining_fraction) ? b.remaining_fraction * 100 : null,
      resetsAt: Date.parse(b.reset_time) / 1000 || null,
    })),
  }));
}

export function avatarQuota(account, model, now = Date.now()) {
  if (!["codex", "antigravity"].includes(account?.provider)) return null;
  const snapshot = account.quota?.time >= (account.checked || 0)
    ? account.quota : { ...account.check, time: account.checked };
  const codex = account.provider === "codex";
  const family = /claude|gpt|openai/i.test(model) ? /claude|gpt/i : /gemini/i;
  const pool = codex ? { name: "Codex", windows: snapshot.limits }
    : snapshot.pools?.find(p => family.test(p.name));
  if (!pool?.windows?.length || !snapshot.time) return null;
  const windows = [300,10080].map(minutes => {
    const b = pool.windows.find(w => w.windowDurationMins === minutes);
    let value = codex ? (Number.isFinite(b?.usedPercent) ? 100-b.usedPercent : null) : b?.remaining;
    if (!Number.isFinite(value) || value < 0 || value > 100 ||
        b.resetsAt*1000 && b.resetsAt*1000 <= now || now-snapshot.time > 15*60000) return null;
    return { value, low: value < 20, reset: b.resetsAt };
  });
  if (!windows.some(Boolean)) return null;
  const lines = windows.map((w,i) => (i ? "内圈 · 每周" : "外圈 · 5 小时") +
    (w ? "剩余 " + Math.floor(w.value*10)/10 + "%" +
      (w.reset ? " · " + new Date(w.reset*1000).toLocaleString("zh-CN") + " 重置" : "") : " · 待刷新"));
  return { windows, title: [account.name + " · " + pool.name,...lines,
    "更新于 " + new Date(snapshot.time).toLocaleTimeString("zh-CN")].join("\n") };
}
