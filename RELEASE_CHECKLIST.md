# 开源公开前检查清单（0.2.1）

- [x] 全量自动化单测通过（52 pass / 0 fail / 1 skip，含四协议自定义 API、持久会话、原生只读、进程树查杀、方案收敛与安全落盘）。
- [x] Electron 桌面端 `custom-smoke.mjs`、`smoke.mjs`、新功能 E2E 及打包成品 exe 冒烟通过。
- [x] 历史提交与作者信息复查完成：无 `.db` / `.env` / 密钥 / `PROJECT_STATE.md` / 个人邮箱泄露。
- [x] 展示截图 `docs/chat.png` 与 `docs/chat-dark.png` 均基于隔离合成数据重新拍摄，无隐私信息。
- [x] `README.md` 已围绕「本地多 AI 参谋部与方案打磨室 → 交付 Harness」重塑产品定位、工作流图示与完整文档。
- [x] `agy.mjs` 已改为优先探测 `PARLIAMENT_AGY_PATH` / `PATH` / `%LOCALAPPDATA%\agy\bin\agy.exe`，消除本机路径硬编码依赖。
- [x] 根目录已添加 `LICENSE`（MIT + NO CLAUDE License, `MITNC-1.0`）并同步 `package.json` 与 `README.md`。
- [x] 已配置 GitHub 仓库 Description、Topics、Private Vulnerability Reporting（若 API 支持）并发布 `v0.2.1` Release 与安装包。
- [ ] **仓库所有者最终操作**：在 GitHub Settings 中手动将仓库可见性切换为 Public。
