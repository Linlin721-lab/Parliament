# 开源公开前检查清单（0.2.1）

- [x] 全量自动化单测通过（52 pass / 0 fail / 1 skip，含四协议自定义 API、持久会话、原生只读、进程树查杀、方案收敛与安全落盘）。
- [x] Electron 桌面端 `custom-smoke.mjs`、`smoke.mjs`、新功能 E2E 及打包成品 exe 冒烟通过。
- [x] 历史提交与作者信息复查完成：无 `.db` / `.env` / 密钥 / `PROJECT_STATE.md` / 个人邮箱泄露。
- [x] 展示截图 `docs/chat.png` 与 `docs/chat-dark.png` 均基于隔离合成数据重新拍摄，无隐私信息。
- [x] `README.md` 已围绕「本地多 AI 参谋部与方案打磨室 → 交付 Harness」重塑产品定位、工作流图示与完整文档。
- [x] `agy.mjs` 已改为优先探测 `PARLIAMENT_AGY_PATH` / `PATH` / `%LOCALAPPDATA%\agy\bin\agy.exe`，消除本机路径硬编码依赖。
- [ ] **仓库所有者确认**：选定并添加根目录 `LICENSE` 文件（例如 MIT 或 Apache-2.0）。
- [ ] **仓库所有者确认**：配置 GitHub 仓库 Description、Topics、私密漏洞报告（Private Vulnerability Reporting）。
- [ ] **仓库所有者确认**：决定是否发布首个带安装包的 GitHub Release 及代码签名策略。
- [ ] **仓库所有者确认**：核对后手动将仓库可见性切换为 Public。
