# 自定义 API

左下角钥匙 → 添加账号 → 自定义 API。可选 Kimi 中国、MiniMax 中国、Ollama、LM Studio 地址预设，也可以手填。预设仅用于填表。每个账号单独设置地址、认证和默认模型，同一服务可以添加多个账号。

| 协议 | Base URL 示例 | 自动追加的生成路径 | 常用认证 |
| --- | --- | --- | --- |
| Chat Completions | https://api.example.com/v1 | /chat/completions | Bearer |
| Responses | https://api.example.com/v1 | /responses | Bearer |
| Anthropic Messages | https://api.example.com/v1 | /messages | x-api-key |
| Gemini GenerateContent | https://generativelanguage.googleapis.com/v1beta | /models/下的模型调用 | x-goog-api-key |

1. 填写包含版本的根地址，省略最右侧的生成路径。不要在地址里附带密钥或查询参数。远程使用 HTTPS。本机可用 http://127.0.0.1:11434/v1 等回环地址，服务允许时选无认证。
2. 保存后刷新模型，或手填服务端给出的完整模型 ID。网关不提供模型列表时，检测可能失败。列表可读也不保证具备生成权限。
3. 在通讯录绑定账号与成员，邀请进群，在点名模式下 @ 一名成员发送短消息验证。实际生成可能产生费用。推理强度先留默认，确认网关支持后再设置。
4. 401 时核对密钥和认证类型，404 时检查版本前缀和模型名。修改地址、协议或认证方式后重新填写密钥。客户端拒绝重定向，请直接填写最终服务地址。

服务商可以收到发给成员的上下文和授权共享的资料。使用不熟悉的网关时先在空群验证。缺失的费用或用量信息不能作为零费用凭据。本地协议测试不代表第三方服务已经实测。
