const $ = (id) => document.getElementById(id);
const fmt = (bytes) => {
  const gb = bytes / 1024 ** 3;
  return gb >= 100 ? gb.toFixed(0) + " GB" : gb.toFixed(1) + " GB";
};
let state = { drives: [], folderName: "", parent: "", valid: false };
let timer = null;

function renderDrives() {
  const box = $("drives");
  box.replaceChildren();
  for (const d of state.drives) {
    const usedPct = d.totalBytes
      ? Math.min(100, Math.round(((d.totalBytes - d.freeBytes) / d.totalBytes) * 100))
      : 0;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className =
      "drive" +
      (state.parent.toLowerCase().startsWith(d.root.toLowerCase()) ? " active" : "");
    const title = document.createElement("b");
    title.append(document.createTextNode(d.letter + " 盘 (" + d.root + ")"));
    if (d.recommended) {
      const badge = document.createElement("span");
      badge.className = "badge";
      badge.textContent = "推荐";
      title.append(badge);
    }
    const bar = document.createElement("div");
    bar.className = "bar";
    const fill = document.createElement("i");
    fill.style.width = usedPct + "%";
    bar.append(fill);
    const meta = document.createElement("div");
    meta.className = "muted";
    meta.textContent = "可用 " + fmt(d.freeBytes) + " / 共 " + fmt(d.totalBytes);
    btn.append(title, bar, meta);
    btn.onclick = () => selectParent(d.root);
    box.append(btn);
  }
}

async function checkPreview(value) {
  const res = await window.setupDesk.preview(value);
  if (value !== $("parent").value) return;
  if (res.ok) {
    state.valid = true;
    $("error").textContent = "";
    $("preview").textContent =
      "最终数据目录：" +
      res.dir +
      (res.hasExistingDb
        ? "（检测到已有议会数据库，启动后将直接载入历史记录）"
        : "（将在此处新建专用目录，不影响其他文件）");
  } else {
    state.valid = false;
    $("preview").textContent = "请先选择一个有效的本地目录";
    $("error").textContent = res.error || "目录不可用";
  }
  $("confirm").disabled = !state.valid;
}

function selectParent(value) {
  state.parent = value;
  $("parent").value = value;
  renderDrives();
  clearTimeout(timer);
  timer = setTimeout(() => checkPreview(value), 80);
}

$("parent").addEventListener("input", (e) => selectParent(e.target.value));
$("browse").onclick = async () => {
  const picked = await window.setupDesk.browse(state.parent);
  if (picked) selectParent(picked);
};
$("cancel").onclick = () => window.setupDesk.cancel();
$("confirm").onclick = async () => {
  if (!state.valid) return;
  $("confirm").disabled = true;
  $("error").textContent = "";
  const res = await window.setupDesk.confirm($("parent").value);
  if (!res?.ok) {
    $("error").textContent = res?.error || "初始化数据目录失败";
    $("confirm").disabled = false;
  }
};

window.setupDesk.info().then((info) => {
  state.drives = info.drives || [];
  state.folderName = info.folderName || "";
  const rec = state.drives.find((d) => d.recommended) || state.drives[0];
  selectParent(rec ? rec.root : "D:\\");
});
