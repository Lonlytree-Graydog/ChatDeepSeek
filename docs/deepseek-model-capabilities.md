# DeepSeek 模型能力维护

DeepSeek 文本模型的可选扩展能力统一配置在 `src/services/chat/targets.ts`。

不要把某项能力直接写进请求构造层或聊天输入组件。先更新能力表，再让现有逻辑按表中的开关工作。

## 能力开关

| 开关             | 控制内容                                            | 关闭时的行为                                           |
| ---------------- | --------------------------------------------------- | ------------------------------------------------------ |
| `images`         | 图片引用、上传入口和发送前校验                      | 选模型、添加图片和发送前都会拒绝图片；普通文档不受影响 |
| `serverTools`    | `deepseek_read_url`、`deepseek_web_search` 请求字段 | 请求中不发送 `tools`；输入框搜索按钮置灰并显示原因     |
| `inlineTitle`    | 会话首轮的 `title.enabled` 字段                     | 不发送内联标题请求，也不记录待写标题状态               |
| `latestReminder` | `latest_reminder` 消息角色和时间、位置上下文快照    | 不创建新快照，并在请求历史中过滤已有快照               |

当前配置：

- `deepseek-flash` 开启全部能力。
- `deepseek-v4-pro` 关闭 `images`、`serverTools`、`inlineTitle` 和 `latestReminder`。

设置页帮助会读取该能力表，只列出当前模型未开启的能力。修改开关后不需要手动同步帮助中的限制列表。

## 官方更新后恢复能力

如果 DeepSeek 宣布某个固定模型 ID 已支持此前缺失的能力：

1. 先以官方文档和实际 API 响应确认能力适用于该固定模型 ID，而不只是别名或网页版产品。
2. 在 `DEEPSEEK_V4_PRO_CAPABILITIES` 中把对应开关改为 `true`。
3. 同步更新相关测试中的能力断言，并为恢复的请求字段补充真实边界验证。
4. 运行 `pnpm verify`、`pnpm build`，再检查实际请求体和界面状态。

请求字段、图片校验、搜索按钮、历史提醒过滤和设置帮助会跟随能力表变化，不需要再修改这些实现分支。

## 新增模型

新增固定模型 ID 时还需要：

1. 在 `src/services/api/types.ts` 的 `ChatModel` 中加入模型 ID。
2. 在 `DEEPSEEK_CHAT_MODELS` 中增加展示名称键、能力配置和菜单顺序。
3. 在 `src/i18n/zh.ts`、`src/i18n/en.ts` 中实现对应的模型展示名称。
4. 只在确认模型支持对应协议后开启能力，不要把 Flash 的全量配置直接复制给未知模型。
