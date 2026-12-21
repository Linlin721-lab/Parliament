<div align="center">
  <img src="icon.png" width="88" alt="Parliament Logo">
  <h1>Parliament · 议会</h1>
  <p><strong>把不同 AI 拉进同一个本地群聊：安全读源码、多轮互审磨方案，一键收敛交付给你的 Coding Harness。</strong></p>
  <p>
    <img src="https://img.shields.io/badge/Platform-Windows%20x64-0078D6?style=flat-square&logo=windows" alt="Windows x64">
    <img src="https://img.shields.io/badge/Stack-Electron%20%2B%20React%2019%20%2B%20SQLite-2563EB?style=flat-square" alt="Electron React SQLite">
    <img src="https://img.shields.io/badge/Node.js-24%2B-339933?style=flat-square&logo=nodedotjs" alt="Node.js 24+">
    <img src="https://img.shields.io/badge/Version-0.2.6.1-14A372?style=flat-square" alt="Version 0.2.6.1">
    <img src="https://img.shields.io/badge/License-MITNC--1.0-E11D48?style=flat-square" alt="MITNC-1.0">
    <img src="https://img.shields.io/badge/Local--First-100%25%20%E6%9C%AC%E5%9C%B0%E5%AD%98%E5%82%A8-6366F1?style=flat-square" alt="Local-First">
  </p>
  <p>
    <a href="https://github.com/Linlin721-lab/Parliament/releases/latest"><strong>下载最新版 · Windows x64</strong></a> ·
    <a href="#为什么需要-parliament">产品定位</a> ·
    <a href="#核心能力">核心能力</a> ·
    <a href="#快速开始">快速开始</a> ·
    <a href="#连接模型">连接模型</a> ·
    <a href="#常用指令与快捷键">指令速查</a> ·
    <a href="#安全与数据隐私">安全隐私</a> ·
    <a href="#开发与验证">开发验证</a> ·
    <a href="#更新记录">更新记录</a>
  </p>
</div>

---

> **Parliament（议会）不是又一个套壳聊天窗，也不是笨重的全功能 IDE。**
> 它是面向 AI 重度用户与工程团队的 **本地多 AI 参谋部与方案打磨室**：让你把 Codex、Antigravity、Gemini、DeepSeek、Ollama 及任意自定义 API 成员拉进同一个群，围绕真实代码库多轮碰撞、交叉挑刺、随时控场，最后一键把定稿方案交付给 **Antigravity / Codex / DSH** 等 Coding Harness 落地执行。

<p align="center">
  <img src="docs/chat.png" alt="Parliament 明亮主题实拍：多 AI 接力方案评审、成员权限分级与一键落盘交付 Harness" width="96%">
</p>
<p align="center">
  <sub>Windows 客户端实拍（合成示例数据）：青禾与远山在绑定工作区下接力审查断点续传方案，底部一键落盘 <code>docs/plans/</code> 并生成 Harness 执行指令。</sub>
</p>

<details>
<summary>查看暗色主题与「长期项目记忆 MEMORY.md」面板实拍</summary>
<p align="center">
  <img src="docs/chat-dark.png" alt="Parliament 暗色主题与 MEMORY.md 长期记忆面板" width="96%">
</p>
</details>

---

## 为什么需要 Parliament？

当你同时使用多个顶级模型（比如让一个设计架构、另一个做边界审查、第三个做压测挑刺）时，常见痛点是：

| 传统做法的痛点 | Parliament（议会）的解法 |
| --- | --- |
| **单模型容易有盲区**，自己赞同自己的拍脑袋方案 | 在同一个群聊中组合不同供应商与角色设定，开启「允许互相唤醒」自动 `@` 接力互审与辩论 |
| **在 3 个网页之间来回复制粘贴**，人类沦为“传话筒” | 同群共享讨论历史；Codex / Antigravity 维持**原生持久会话**，后续只同步增量发言，省 Token 不失忆 |
| **云评审脱离真实代码**，方案写满幻觉路径与臆造函数 | 一句 `/bind <目录>` 绑定项目，成员开「**只读**」即可以原生只读沙箱检索源码与行号，绝不改坏文件 |
| **聊完几十条散落聊天记录**，交给 Harness 还要手动整理 | 一键 **「收敛方案（`/pack`）」**，消息气泡一键 **「复制为 Harness 提示词」** 或 **「保存到 `docs/plans/`」** |
| **重型多 Agent IDE 启动慢、配置重、强绑定 Git Worktree** | 轻量桌面端 + 单本地 SQLite，像微信/飞书群聊一样秒开即用，一切数据留在你自己指定的磁盘 |

```mermaid
flowchart LR
  A["1. 绑定项目目录<br/>/bind D:\\your-project"] --> B["2. 多 AI 同群磨方案<br/>只读查源码 · 持久会话 · 接力挑刺"]
  B --> C["3. 人类随时控场<br/>划词引用 · 排队追问 · 聊歪回退"]
  C --> D["4. 一键收敛定稿<br/>/pack 或工具栏「收敛方案」"]
  D --> E["5. 直连 Harness 落地<br/>复制提示词 / 保存 docs/plans/*.md"]
```

---
## 核心能力

### 1. 多模型同群协作与原生持久会话
- **7 种会议模式**：点名模式、自由讨论、会议模式、辩论模式、工作模式、主持人模式、静默模式；支持自定义轮数、调用上限、估算预算与无进展空闲超时（默认不限时，流式输出与工具步骤自动续期）。
- **真·持久会话 + 增量群聊**：Codex（`thread/resume`）与 Antigravity（`--conversation`）成员在群内各自维护持久上下文，后续发言仅注入自上次发言后的增量群聊（包裹于 `<quoted_room_history>` 围栏隔离身份，长文点名段落自动保底防截断），失效时自动无感降级重建。
- **成员独立配置**：账号与成员解耦，可给不同角色（产品、架构、审查、测试）自由指定模型、推理强度、性格提示词与权限，单条消息支持临时覆写模型与强度。

### 2. 四级本地权限与实时执行轨迹

| 权限档位 | 适用场景 | 实际能力边界 |
| --- | --- | --- |
| **禁止** | 纯文本头脑风暴 | 仅文本对话，无法访问任何本地文件或命令 |
| **只读**（推荐磨方案） | 结合真实源码做方案评审 | Codex（`read-only` 沙箱）与 Antigravity（`plan + sandbox`）可直接检索、阅读绑定目录源码与行号；**严禁改文件与执行写命令** |
| **审批写** | 受控修改代码/文档 | AI 提交修改提案，人类在文件面板审阅 Diff 后逐条批准或拒绝，未批准绝不落盘 |
| **完全权限** | 直接落地执行 | API 成员直接读写/删除工作区文件（保留可撤销历史）；Codex 与 Antigravity 开放原生本地读写与命令工具，气泡内实时折叠展示执行轨迹，仍严格保护应用数据目录与敏感凭据 |

### 3. 专为“多轮磨方案”设计的控场体验
- **忙碌时排队追问（Queue & Steer）**：AI 输出时可继续发追问排在输入框上方（支持调序、退回编辑、一键合并发送、`Ctrl+Enter` 立即插队）；上一轮异常或停止时**队列自动暂停**防连环翻车。
- **划词引用 & 长对话导航轨**：在消息区选中任意几行文字浮出「引用到输入框」直接 `@` 另一位成员挑刺；长讨论右侧自动出现消息导航轨，点击直达并高亮。
- **聊歪一键回退（Rewind）**：用户消息右键「回退到此消息并重编」，清理该节点及之后分支并自动重置持久会话，原指令退回输入框修改重发。
- **图片打标批注回发**：点击聊天图片查看大图后，可放编号图钉写修改备注，自动合成标注 PNG 与文字填入输入框。
- **长期项目记忆（`MEMORY.md`）**：右侧「记忆」标签页直接编辑纯文本项目红线、技术栈约束与已拍板决策，新会话与变更时自动注入参谋团，并可随时查看/一键重置成员持久会话。
- **方案收敛与交付 Harness**：点工具栏 **「收敛方案」** 或发 `/pack [重点]` 一键收口终版实施文档；任意消息可一键 **「复制为 Harness 提示词」** 或 **「保存方案到项目目录（`docs/plans/plan-*.md`）」**，无缝交给 Antigravity / Codex / DSH 执行。

### 4. 稳健底座与日常桌面体验
- **Windows 工程防踩坑**：内置 `AGY_CLI_DISABLE_AUTO_UPDATE=true` 防自动更新抢焦点、保留 `stderr` 尾部精准报错归因、Windows `taskkill /t /f` 进程树查杀（带自身 Electron PID 防误杀门禁）、Codex 路径缓存、主进程流式 delta 批合并、消息序号水位线防停止竞态，以及任务执行中自动防休眠（`powerSaveBlocker`）。
- **图形化选盘与安全迁移**：首次启动自动检测本机所有磁盘剩余空间并推荐充裕的非系统盘，支持在设置中一键热备迁移聊天记录与账号到其他磁盘；内置全套右键菜单、代码块一键复制、明暗主题与可信局域网手机配对控制。

### 5. 交付验收

在会话工具栏点击「验收交付」，可选取绑定目录 `docs/plans/` 下最近的 `plan-*.md` 或最近的群消息，粘贴运行日志并添加最多四张截图。也可直接发送 `/verify` 加补充说明，这会立即向可用成员发起验收。指定成员时请使用有效的 @ 提及。

- 默认只读。勾选自动化测试或发送 `/verify --test` 可要求成员生成脚本。拥有完全权限的成员可能直接执行，请先确认项目及输入可信。
- 仅抓取第一个绑定目录的工作区变更。未跟踪文件仅列名，非 Git 项目列出近期文件。Diff 和日志会截断，未覆盖部分应标注未验证。发送前检查敏感内容，选中成员的服务商会收到证据。
- 账号可手动设定视觉能力。混合群先由视觉成员读图，纯文本成员依据摘要复核。可复制返工指令或手动追加结论到会话 `MEMORY.md`。

### 6. 订阅额度与用量估算

群成员、私聊列表和 @ 候选中的 Codex 与 Antigravity 订阅成员可在头像外显示额度双环。外圈表示 5 小时剩余量，内圈表示每周剩余量。低于 20% 的圈变红，耗尽时显示红色虚线。悬停可查看百分比与服务商提供的重置时间。

启动后自动查询，每 5 分钟刷新。同一账号共享额度，Antigravity 按当前模型选择额度池。API 账号及没有有效额度数据的成员不显示双环。

在设置页可查看当前版本。启动时刷新模型并访问 DeepSeek 中文定价页与 OpenRouter 模型目录。用量金额优先采用账号单价，否则参考 DeepSeek 高峰价、OpenRouter 折算价或内置估价。历史缺价记录按同步时价格补算。订阅等效金额仅供参考。

---

## 快速开始

### 方式一：直接下载安装包（推荐）
前往 [GitHub Releases](https://github.com/Linlin721-lab/Parliament/releases/latest) 下载 Windows x64 安装程序（`.exe`），无需安装 Node.js。

> 注：当前安装包未进行商业代码签名，首次运行时 Windows SmartScreen 可能提示「Windows 已保护你的电脑」，核对 Release 页提供的 SHA-256 后点击 **更多信息 → 仍要运行** 即可。

### 方式二：从源码启动
- **操作系统**：Windows 10 / 11 (x64)
- **源码运行依赖**：Node.js 24+ 与 npm

```powershell
git clone https://github.com/Linlin721-lab/Parliament.git
cd Parliament
npm ci --ignore-scripts
node node_modules/electron/install.js
npm start
```

第二次启动直接运行 `npm start` 即可。

**首次启动选盘**：客户端会弹出图形化「选择数据存储位置」引导窗，自动列出本机所有磁盘的剩余空间并推荐充裕的非系统盘，也支持浏览任意文件夹。聊天记录、数据库、账号授权、缓存与日志统一保存在你所选父目录的专用子目录中；进入软件后也可随时在 **设置 → 数据存储位置 → 更改位置到其他磁盘** 中热备迁移到其他磁盘。

<details>
<summary>高级选项：通过环境变量临时指定数据目录</summary>

```powershell
$env:PARLIAMENT_STORAGE_ROOT = "D:\YourCustomParent"
npm start
```

该环境变量仅对当前终端生效，不会覆盖界面中记住的存储位置。

</details>

---

## 连接模型

点击左下角钥匙图标，进入 **账号管理 → 添加账号**。账号与群成员解耦：同一个账号可绑定多名不同职责的成员，也可为不同成员绑定不同供应商做横向对比。

| 供应商 | 接入准备 |
| --- | --- |
| **Codex** | 安装官方 Windows 版 Codex 或确保 `codex.exe` 在 `PATH` 中，按引导登录 ChatGPT 即可；支持原生 `read-only` / `danger-full-access` 沙箱与 `thread/resume` 持久会话 |
| **Antigravity (`agy`)** | 安装并登录官方 `agy` CLI（自动探测 `PATH` 与 `%LOCALAPPDATA%\agy\bin\agy.exe`，也可通过 `PARLIAMENT_AGY_PATH` 指定）；支持原生只读查代码与 `--conversation` 持久会话 |
| **Gemini Web 浏览器自动化集成（实验性）** | 使用 Microsoft Edge 独立登录，无需 API Key。支持网页模型选择、流式回复和按成员续聊 |
| **Google Gemini** | 填写支持文本生成的 Gemini API Key，自动拉取可用模型列表 |
| **DeepSeek** | 填写 DeepSeek 开放平台 API Key，支持思考深度与缓存命中用量统计 |
| **自定义 API / 本地模型** | 原生支持 **Chat Completions / Responses / Anthropic Messages / Gemini GenerateContent** 四大协议，内置 Kimi、MiniMax、Ollama、LM Studio 预设（详阅 [PROVIDERS.md](PROVIDERS.md)） |

### Gemini Web 浏览器自动化集成（实验性）

议会通过独立的 Microsoft Edge 浏览器配置打开 Gemini 网页，自动选择模型、填写并发送消息、读取回复。这是第三方开发的功能，使用你在网页上登录的 Google 账号。使用前请先阅读下方风险说明。

#### 使用风险

- **平台规则与账号安全**　请遵守 [Google 服务条款](https://policies.google.com/terms?hl=zh-CN) 和 [Gemini 应用政策与隐私说明](https://support.google.com/gemini/answer/13594961?hl=zh-CN)，包括网页对自动化访问的机器可读限制。遇到验证码、安全验证或访问限制时，请暂停自动化并按官方提示处理。严重或反复违规可能导致服务访问被暂停、终止，甚至账号被删除。
- **发送范围与隐私**　议会会向 Gemini 提交本轮提示词、相关群聊上下文、引用的文件正文和图片。其他附件勾选「原件发给 Gemini Web」后也会上传。内容可能保留在 Google 账号的活动记录中。请先检查群聊、截图和项目文件，避免发送密钥、个人信息或未经授权的资料。
- **本地登录状态**　删除议会中的账号条目会保留独立 Edge 配置中的登录资料。共用电脑或移交设备前，请先在该独立窗口退出 Google 账号。不要分享浏览器配置目录。
- **额度与重试**　自动回复、多成员讨论和后台任务都可能消耗网页额度。议会无法准确显示剩余额度，请以 Gemini 网页为准。网页改版、登录过期或网络中断可能导致发送失败或回复不完整。超时后请先查看网页对话记录，确认请求是否已发出，再决定是否重试。

#### 登录与使用

1. 添加 **Gemini Web · 实验版** 账号并保存。点「登录」，在独立 Edge 窗口完成登录。关闭该窗口，回到议会点「检测」。
2. 绑定成员后，在「编辑资料」中选择默认模型。启动时会刷新可用模型，也可以在 @ 成员时临时选择。指定模型不可用时会停止发送。
3. 同一成员在同一会话中复用网页对话。需要新开对话时，到「记忆」面板重置该成员的持久会话。重置不会删除网页历史。

### 30 秒上手你的第一次多 AI 方案评审
1. 在 **账号管理** 添加 1–2 个账号；在 **通讯录** 创建两名成员（例如 `青禾 · 架构设计` 与 `远山 · 边界审查`），将权限设为 **只读**。
2. 新建群聊邀请两人，在输入框发送 `/bind D:\your-project` 绑定你的项目目录，勾选「允许互相唤醒」。
3. 发送：`@青禾 结合项目源码评估模块拆分方案，核对真实文件后 @远山 指出边界风险与验收点。`
4. 讨论几轮达成共识后，点击工具栏 **「收敛方案」**（或发 `/pack`），再点 **「复制为 Harness 提示词」** 或 **「保存方案到项目目录」**，直接丢给你常用的 Harness 开工。

---

## 常用指令与快捷键

| 方式 | 用法示例 | 作用 |
| --- | --- | --- |
| 绑定项目目录 | `/bind D:\my-app` 或 `绑定目录 "D:\My Project"` | 直接在聊天框将项目绑定为本群工作区（支持边绑定边 `@成员` 派活） |
| 查看/解绑目录 | `/roots` · `/unbind 1` · `/unbind 全部` | 查看当前已绑定目录或精确解绑 |
| 收敛终版方案 | `/pack` 或 `/pack 聚焦并发安全与兼容` | 自动挑选成员把本群多轮讨论收敛为可直接交付 Harness 的实施方案 |
| 验收交付 | `/verify` 或 `/verify 核对重试逻辑` | 对照最近方案与工作区变更发起验收。需要选取群消息或添加截图时，使用工具栏「验收交付」 |
| 后台/定时任务 | `后台任务 整理压测报告` · `30分钟后提醒我 复核方案` | 后台异步执行完成后主动提醒，或安排不调用模型的定时提醒 |
| 快捷键 | `Enter` 发送/排队 · `Ctrl+Enter` 立即插队 · `Shift+Enter` 换行 · `Ctrl+K` 搜索会话 | 双击聊天头像快速 `@TA`，右键消息/会话/成员/目录展开完整菜单 |

---

## 安全与数据隐私

- **100% 本地优先**：聊天记录、任务、记忆与配置全部保存在你指定磁盘的本地 `SQLite` 数据库中，无任何第三方中转后端或遥测上报。
- **凭据加密隔离**：API Key 经 Windows `safeStorage`（DPAPI）加密落盘，绝不注入提示词或渲染层日志；Codex 账号按独立 `CODEX_HOME` 隔离运行。
- **边界保护与防注入**：严格拒绝绑定应用数据目录、磁盘根目录、符号链接及常见敏感路径；跨 AI 群聊增量消息统一包裹在 `<quoted_room_history>` 围栏内，明确声明不可更改权限；仅用户本人指令可触发 `/bind` 与权限变更。
- **零侵入手机配对**：局域网手机控制默认关闭，按需开启自签名 HTTPS + 3 分钟一次性配对码（30 分钟自动失效），核对证书指纹后方可接入。

更多安全规范与漏洞披露请阅读 [SECURITY.md](SECURITY.md)。

---

## 常见问题

<details>
<summary><b>为什么发了消息群里没有人回复？</b></summary>

请依次检查：① 成员是否已在通讯录绑定可用账号并被邀请进当前群；② 在「点名模式」下是否使用 `@` 提及了成员；③ 群聊是否处于「已暂停」或成员被「禁言」状态；④ 单条指令的调用上限是否过小。

</details>

<details>
<summary><b>「只读」和「完全权限」有什么区别？磨方案推荐哪一档？</b></summary>

磨方案强烈推荐 **「只读」**：Codex 和 Antigravity 都能直接用原生只读工具翻看你绑定项目的真实代码和行号，消除幻觉，但操作系统/权限级禁止修改文件或跑写命令。只有在需要 AI 直接动手改文件或跑命令时，再临时切为「审批写」或「完全权限」。

</details>

<details>
<summary><b>如何验证自定义 API 或本地 Ollama 是否连通？</b></summary>

在 **账号管理 → 自定义 API** 选择对应协议（如 Ollama 选 Chat Completions，地址 `http://127.0.0.1:11434/v1`，认证选无认证），保存后点击检测并发送一条短消息验证生成能力。详细排查见 [PROVIDERS.md](PROVIDERS.md)。

</details>

---

## 开发与验证

| 命令 | 说明 |
| --- | --- |
| `npm run build` | 使用 esbuild 构建前端产物（运行桌面测试前执行） |
| `npm test` | 运行核心调度、协议、安全边界、持久会话与方案交付等 50+ 项自动化单元测试 |
| `node custom-smoke.mjs` | 在隔离的 Electron 窗口内用本地 HTTP 桩端到端验证账号、模型发现、点名、用量与密钥隔离 |
| `node smoke.mjs` | 综合桌面端冒烟测试（含界面交互、主题切换、数据库备份与局域网 HTTPS 配对） |
| `npm run pack` | 构建 Windows x64 NSIS 安装程序（输出至 `release/`） |

> 原生本机 Codex 握手测试需显式启用 `PARLIAMENT_CODEX_TEST=1`。

### 代码结构速览

| 模块 | 核心入口 |
| --- | --- |
| 主进程与存储迁移 | [main.mjs](main.mjs) · [preload.cjs](preload.cjs) · [storage.mjs](storage.mjs) · [proc-guard.mjs](proc-guard.mjs) |
| 群聊调度与方案交付 | [core.mjs](core.mjs) · [harness.mjs](harness.mjs) · [orders.mjs](orders.mjs) · [handoff.mjs](handoff.mjs) |
| 模型与原生 CLI 适配 | [providers.mjs](providers.mjs) · [agy.mjs](agy.mjs) · [custom.mjs](custom.mjs) · [tuning.mjs](tuning.mjs) · [cam.mjs](cam.mjs) |
| 前端界面与高频工具 | [ui.jsx](ui.jsx) · [PlanTools.jsx](PlanTools.jsx) · [ContextMenu.jsx](ContextMenu.jsx) · [Accounts.jsx](Accounts.jsx) · [Board.jsx](Board.jsx) · [Files.jsx](Files.jsx) · [Usage.jsx](Usage.jsx) |
| 本地只读与远程配对 | [files.mjs](files.mjs) · [project-read.mjs](project-read.mjs) · [reader.mjs](reader.mjs) · [remote.mjs](remote.mjs) · [alerts.mjs](alerts.mjs) |

---

## 更新记录

- [v0.2.6.1](https://github.com/Linlin721-lab/Parliament/releases/tag/v0.2.6.1) **Gemini Web 浏览器自动化集成（实验性）**　支持流式回复、持续对话、模型选择和多模态附件。
- [v0.2.3](https://github.com/Linlin721-lab/Parliament/releases/tag/v0.2.3) **订阅额度双环**　在成员头像上查看 5 小时和每周剩余额度。
- [v0.2.2](https://github.com/Linlin721-lab/Parliament/releases/tag/v0.2.2) **交付验收**　对照方案、代码变更、日志与截图复核交付。

[完整更新记录](CHANGELOG.md) · [所有发布版本](https://github.com/Linlin721-lab/Parliament/releases)

---

## 许可协议

本项目采用 **[MIT + NO CLAUDE License (MITNC-1.0)](LICENSE)**（`SPDX-License-Identifier: LicenseRef-MITNC-1.0`）：在标准 MIT 宽松许可基础上，明确保留针对 Anthropic 及其关联实体、爬虫、模型与训练流水线的全部权利（独立第三方用户正常使用不受限制）。

相关文档：[许可全文](LICENSE) · [安全与贡献](SECURITY.md) · [自定义 API 指南](PROVIDERS.md) · [第三方组件](THIRD_PARTY.md) · [依赖清单](DEPENDENCIES.tsv) · [发布前检查](RELEASE_CHECKLIST.md)
