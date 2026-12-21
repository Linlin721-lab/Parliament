const order = ["none", "minimal", "low", "medium", "high", "xhigh", "max"];
const suffix = /-(none|minimal|low|medium|high|xhigh|max)$/;
export function catalog(a) {
  const groups = new Map();
  for (const row of a?.models || []) {
    const match = a.provider === "antigravity" && row.id.match(suffix);
    const id = match ? row.id.slice(0, -match[0].length) : row.id;
    if (!groups.has(id))
      groups.set(id, {
        id,
        name: match
          ? (row.name || id)
              .replace(/\s*\((none|minimal|low|medium|high|xhigh|max)\)$/i, "")
              .replace(suffix, "")
          : row.name || id,
        variants: {},
      });
    if (match) groups.get(id).variants[match[1]] = row.id;
  }
  return [...groups.values()];
}
export function tuning(a, ...layers) {
  const items = catalog(a);
  const ag = a?.provider === "antigravity";
  const raw = layers.find((x) => x?.model)?.model || "";
  const family = items.find(
    (x) => x.id === raw || Object.values(x.variants).includes(raw),
  );
  if(a?.provider==="geminiWeb") return {items,levels:[],model:raw,effort:"",id:raw,name:family?.name || (raw?"模型不可用":"网页默认"),encoded:false};
  const levels =
    family && ag
      ? order.filter((k) => family.variants[k])
      : a?.provider === "deepseek"
        ? ["none", "low", "high", "max"]
        : a?.provider === "custom" && a.protocol === "anthropic"
          ? ["low", "medium", "high", "max"]
          : (a?.provider === "custom" && a.protocol === "gemini") ||
              a?.provider === "google"
            ? ["minimal", "low", "medium", "high"]
            : ["low", "medium", "high", "xhigh"];
  const choices = layers.flatMap((x) => [
    x?.effort,
    ag && x?.model?.match(suffix)?.[1],
  ]);
  const effort =
    choices.find(
      (x) => x && ((!ag && a?.provider !== "custom") || levels.includes(x)),
    ) ||
    (ag && family && levels.length
      ? levels.includes("medium")
        ? "medium"
        : levels[0]
      : "");
  const model = family?.variants[effort] || raw;
  return {
    items,
    levels,
    effort,
    model,
    id: family?.id || raw,
    name: family?.name || raw,
    encoded: !!family?.variants[effort],
  };
}
