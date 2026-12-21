# 更新记录

[返回 README](README.md) · [下载最新版](https://github.com/Linlin721-lab/Parliament/releases/latest)

## [v0.2.6.1](https://github.com/Linlin721-lab/Parliament/releases/tag/v0.2.6.1) · Gemini Web 流式回复与续聊 · 2026-12-21

- 实时展示网页回复，页面修订前文时同步更新气泡，结束后只保存最终答案。
- 按会话和成员保存网页对话，重启后可续聊。在「记忆」面板可单独重置。
- 支持图片、截图和选发的附件原件。附件合计上限 10 MB，具体格式取决于 Gemini 网页。
- 本次公开版合并了以下三个本地开发版本的改动。

### v0.2.6 · 网页模型选择

启动时获取并缓存可用模型，过滤升级入口。支持成员默认模型和 @ 单次选择，发送前检查网页实际选项。

### v0.2.5 · 登录检测

修复隐藏账号入口导致的误报。启动时复查上次检测未通过的网页账号。

### v0.2.4 · Gemini Web 实验版

首次支持通过独立的 Microsoft Edge 配置登录 Gemini 网页。该入口与 Antigravity 和 Gemini API 分开。

## [v0.2.3](https://github.com/Linlin721-lab/Parliament/releases/tag/v0.2.3) · 订阅额度双环 · 2026-12-21

- 群成员、私聊列表与 @ 候选支持 Codex 和 Antigravity 订阅额度。外圈对应 5 小时，内圈对应每周。
- 悬停查看剩余百分比及服务商提供的重置时间。额度耗尽时显示红色虚线，API 账号及缺少有效数据的成员不显示额度环。
- 启动时查询额度，之后每 5 分钟刷新。Antigravity 根据当前模型选择额度池。

## [v0.2.2](https://github.com/Linlin721-lab/Parliament/releases/tag/v0.2.2) · 交付验收 · 2026-12-21

- 工具栏新增「验收交付」。可选择已保存的方案或群消息为基准，结合 Git 变更或近期文件列表、日志和最多四张截图发起验收。
- 新增账号视觉能力设置。混合群可先由视觉成员提取截图事实，再由纯文本成员结合摘要复核。
- 支持按需生成自动化测试脚本、复制返工指令及将结论追加到会话记忆。
- 设置页显示版本号。启动时刷新模型及参考定价，用量页支持补算历史缺价记录。

## [v0.2.1](https://github.com/Linlin721-lab/Parliament/releases/tag/v0.2.1) · 工作区与方案交付 · 2026-12-21

- 支持在会话中绑定工作区，按成员设置访问权限，使用原生只读模式和持久会话。
- 支持查看执行进度、排队发送消息和设置空闲超时。新增消息与会话右键菜单、代码复制和图片查看。
- 可将讨论结果保存到项目的 `docs/plans/` 目录，或复制为编程工具可用的提示词。
- 首次启动可选择本地数据目录并记住位置。

## 公开发布前的开发版本

以下版本可在仓库提交历史中查阅，没有单独的 GitHub Release。

- [0.2.0](https://github.com/Linlin721-lab/Parliament/commit/ab6aacf)　新增自定义 API 账号和协议测试，将 Windows 预览版的数据与日用版分开。
- [0.1.12](https://github.com/Linlin721-lab/Parliament/commit/586a8cb)　当前仓库的初始源码，包含多成员群聊、后台任务、本地资料读取与项目交接。
