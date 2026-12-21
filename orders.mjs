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
