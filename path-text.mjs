export function localPath(text) {
  if (
    typeof text !== "string" ||
    text.includes(String.fromCharCode(96).repeat(3)) ||
    text.includes("~~~")
  )
    return "";
  const paths = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim().replace(/^(?:@(?:\[[\w-]+\]|[^\s]+)\s+)+/, "");
    if (!line || line.startsWith(">")) continue;
    if (!/[a-z]:[\\/]/i.test(line)) continue;
    const quoted = line.match(/["“‘']([a-z]:[\\/][^"”’']+)["”’']/i);
    const bare = line.match(
      /^(?:[请帮我麻烦你来先直接再下读看分析阅读检查打开了解熟悉这个项目地址路径文件夹后台任务执行一:：\s]{0,40})?([a-z]:[\\/].+)$/i,
    );
    const file = quoted?.[1] || bare?.[1]?.trim();
    if (file) paths.push(file);
  }
  return paths.length === 1 ? paths[0] : "";
}
export function isHandoff(name = "", text = "") {
  return (
    /(?:^|[\\/])(?:project[_ -]?state|[^\\/]*(?:handoff|hand[-_ ]?over|交接|接续说明)[^\\/]*)\.(?:md|markdown|txt)(?:\.txt)?$/i.test(
      name,
    ) ||
    /<!--\s*[\w-]*HANDOFF-BEGIN\b/i.test(text) ||
    /^#{1,3}\s+.*(?:交接书|项目交接|请从这里接手|交接说明|交接文档|项目接续|project handoff)/im.test(
      text,
    )
  );
}
