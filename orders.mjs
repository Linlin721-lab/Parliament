export function formatHarnessPrompt({ text, room, planPath = "" }) {
  const roots = room?.roots || [];
  const mem = String(room?.memoryMd || room?.project || "").trim();
  const lines = [
    "请严格按照以下已打磨确认的方案实施并完成验收：",
    roots.length ? "项目工作区目录：" + roots.join("；") : "",
    planPath ? "方案文档已保存至：" + planPath : "",
    mem ? "\n## 项目背景与硬约束（MEMORY）\n" + mem.slice(0, 3000) : "",
    "\n## 终版实施方案\n" + String(text || "").trim(),
    "\n## 执行要求\n- 严格遵循方案范围与红线，不擅自扩大无关重构；\n- 改动前先核对当前真实文件状态；\n- 完成后给出改动清单与真实测试/验收证据。",
  ];
  return lines.filter(Boolean).join("\n");
}
export function formatReworkPrompt({ text, room, planPath = "" }) {
  const roots = room?.roots || [];
  const mem = String(room?.memoryMd || room?.project || "").trim();
  const lines = [
    "请根据议会独立验收反馈进行精准返工修复，并重新完成自测验收：",
    roots.length ? "项目工作区目录：" + roots.join("；") : "",
    planPath ? "原方案参考路径：" + planPath : "",
    mem ? "\n## 项目硬约束（MEMORY）\n" + mem.slice(0, 3000) : "",
    "\n## 验收发现问题与返工清单\n" + String(text || "").trim(),
    "\n## 返工要求\n- 逐条修复上述缺陷，不改动无关模块；\n- 修复后给出实际运行的测试/验收证据与修改文件列表。",
  ];
  return lines.filter(Boolean).join("\n");
}
export function parseVerifyCommand(text) {
  if (typeof text !== "string" || text.includes("```") || text.includes("~~~"))
    return null;
  const trimmed = text.trim();
  const stripped = trimmed
    .replace(/^(@(?:\[[\w-]+\]|[^\s，。！？、:：]+)\s+)+/, "")
    .trim();
  const m = stripped.match(/^(?:\/verify\b|验收交付|开始验收|验收方案)[：:\s]*([\s\S]*)$/i);
  if (!m) return null;
  return { note: m[1].trim() };
}
export function parsePackCommand(text) {
  if (typeof text !== "string" || text.includes("```") || text.includes("~~~"))
    return null;
  const trimmed = text.trim();
  const stripped = trimmed
    .replace(/^(@(?:\[[\w-]+\]|[^\s，。！？、:：]+)\s+)+/, "")
    .trim();
  const m = stripped.match(/^(?:\/pack\b|收敛(?:终版)?方案|打包方案)[：:\s]*([\s\S]*)$/i);
  if (!m) return null;
  return { focus: m[1].trim() };
}
export function parseRootCommand(text) {
  if (
    typeof text !== "string" ||
    text.includes("```") ||
    text.includes("~~~")
  )
    return null;
  const trimmed = text.trim();
  const stripped = trimmed
    .replace(/^(@(?:\[[\w-]+\]|[^\s，。！？、:：]+)\s+)+/, "")
    .trim();
  const hasMentions = stripped !== trimmed;
  if (/^(?:\/roots|查看(?:已绑定)?(?:项目)?(?:目录|工作区)|已绑定(?:目录|工作区))$/i.test(stripped))
    return { action: "list", hasMentions, rest: "" };
  const unbind = stripped.match(
    /^(?:\/unbind\b|(?:取消绑定|解绑)(?:项目)?(?:目录|工作区)?)[：:\s]*([\s\S]*)$/i,
  );
  if (unbind) {
    const firstLine = unbind[1].split(/\r?\n/)[0].trim();
    const quoted = firstLine.match(/^["“‘']([^"”’']+)["”’'](.*)$/);
    const target = quoted ? quoted[1].trim() : firstLine;
    const rest = (
      (quoted ? quoted[2].trim() : "") +
      "\n" +
      unbind[1].split(/\r?\n/).slice(1).join("\n")
    ).trim();
    return { action: "unbind", target, hasMentions, rest };
  }
  const bind = stripped.match(
    /^(?:\/bind\b|绑定(?:项目目录|项目工作区|项目|目录|工作区))[：:\s]+([\s\S]+)$/i,
  );
  if (!bind) return null;
  const tail = bind[1].trim();
  const [line0, ...moreLines] = tail.split(/\r?\n/);
  const quoted = line0.match(/^["“‘']([a-z]:[\\/][^"”’']+)["”’']([\s\S]*)$/i);
  if (quoted) {
    const rest = [quoted[2].trim(), ...moreLines].filter(Boolean).join("\n").trim();
    return { action: "bind", rawPath: quoted[1].trim(), quoted: true, hasMentions, rest };
  }
  const bare = line0.match(/^([a-z]:[\\/].+)$/i);
  if (!bare) return { action: "bind", rawPath: line0.trim(), quoted: false, hasMentions, rest: moreLines.join("\n").trim() };
  return {
    action: "bind",
    rawPath: bare[1].trim(),
    quoted: false,
    hasMentions,
    rest: moreLines.join("\n").trim(),
  };
}
export function parseOrder(text) {
  const body = text
    .trim()
    .replace(/^(@(?:\[[\w-]+\]|[^\s]+)\s+)+/, "")
    .trim();
  const match = body.match(
    /^(?:请|麻烦你|帮我)?(?:在)?\s*(\d{1,7})\s*(秒钟?|s|分钟|分|min|小时|h|天)\s*(?:钟)?后[，,\s]*(提醒我|通知我|给我发(?:送)?(?:一条)?(?:消息|信息)?|发(?:送)?(?:消息|信息)?(?:给我)?|执行任务|执行|开始任务)[：:,，\s]*([\s\S]*)$/i,
  );
  if (match && +match[1]) {
    const delay =
      Number(match[1]) *
      {
        秒: 1,
        秒钟: 1,
        s: 1,
        分钟: 60,
        分: 60,
        min: 60,
        小时: 3600,
        h: 3600,
        天: 86400,
      }[match[2].toLowerCase()] *
      1000;
    const reminder = !/执行|开始/.test(match[3]);
    const title = match[4].trim() || (reminder ? "时间到了" : "");
    if (title) return { delay, title, reminder };
  }
  const explicit = body.match(
    /^(?:\/task\b|后台任务|后台执行|执行任务)[：:\s]*([\s\S]+)$/i,
  );
  if (
    explicit ||
    /(?:做完|完成|结束|搞定|处理完)(?:之后|后|了)?[^。！？\n]{0,16}(?:汇报|告诉我|通知我|发消息|发信息|回复我|给我发|向我报告)/.test(
      body,
    )
  )
    return { title: explicit?.[1] || body };
}
