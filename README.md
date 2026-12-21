# Parliament Preview · 议会 0.2.0

在 Windows 桌面群聊中组织独立的 AI 成员，通过点名交接任务、查看进度并审阅文件变更。可独立使用，不要求安装 Codex Account Manager。

## 第一次使用

1. 在左下角钥匙入口添加 Codex、DeepSeek、Google Gemini、Antigravity 或 [自定义 API](PROVIDERS.md)。可配置多个 DeepSeek 账号。Antigravity 跟随本机 CLI 当前登录。CAM 双账号绑定是可选功能。
2. 在通讯录创建成员并选择账号。群聊邀请成员后输入 @，选择一人或多人。单条消息的模型与推理强度优先于群设置、成员和账号默认值。
3. 从点名模式开始，核对费用和调用上限。暂停会阻止后续调度，停止会取消队列并尝试中断在途请求。后台任务可在看板单独管理。
4. 共享项目路径前确认参与成员可读取哪些资料。持续关联会让后续请求重新读取项目，自动交接可更新项目交接书。可在会话中暂停或忘记资料。普通文件变更提案需人工审批。
5. 手机访问默认关闭。开启后核对电脑显示的证书指纹再配对。仅在可信私网使用，用完关闭。

## 构建与验证

当前基线要求 Windows x64、Node.js 24 和可用的 D 盘。建议在 D 盘的独立测试机器或虚拟机验证。

~~~powershell
npm ci --ignore-scripts
node node_modules/electron/install.js
npm run build
npm test
node custom-smoke.mjs
~~~

npm start 启动常规客户端，npm run pack 构建安装器。预览版默认使用 D:\ParliamentPreviewData，不迁移日用版数据。可用 PARLIAMENT_STORAGE_ROOT 指定非 C 盘的父目录。custom-smoke.mjs 使用本机模拟接口。另一个脚本 smoke.mjs 使用独立测试目录，会短暂开启局域网 HTTPS。原生 Codex 检测需显式启用 PARLIAMENT_CODEX_TEST=1。

## 限制

Antigravity CLI 另行安装，当前查找 D:\Programs\ParliamentCLI\agy.exe。Google 文本 API 需要适用的独立密钥。外部服务产生的用量由相应账户承担。可用 PARLIAMENT_AGY_PATH 指定 CLI 路径。当前为私有预览，未授权公开分发。参见 SECURITY.md 和 RELEASE_CHECKLIST.md。
