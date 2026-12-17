# ChatDeepSeek

**本地优先的 DeepSeek 工作台，整合多轮对话、媒体生成与长上下文管理。**

[English](README.md) · [最新版本](https://github.com/Lonlytree-Graydog/ChatDeepSeek/releases/latest) · [参与贡献](CONTRIBUTING.md) · [反馈问题](https://github.com/Lonlytree-Graydog/ChatDeepSeek/issues)

[![CI](https://github.com/Lonlytree-Graydog/ChatDeepSeek/actions/workflows/ci.yml/badge.svg)](https://github.com/Lonlytree-Graydog/ChatDeepSeek/actions/workflows/ci.yml)
[![最新版本](https://img.shields.io/github/v/release/Lonlytree-Graydog/ChatDeepSeek)](https://github.com/Lonlytree-Graydog/ChatDeepSeek/releases/latest)
[![MIT 许可证](https://img.shields.io/github/license/Lonlytree-Graydog/ChatDeepSeek)](LICENSE)

ChatDeepSeek 是一个基于 React、TypeScript 和 Node.js 构建的 Windows 桌面应用，同时支持在本地托管 Web 版。它将 DeepSeek 多轮对话、图像 / 音频 / 视频生成、富内容预览和自动上下文压缩整合到一个工作台中。所有 API 请求都经过本地后端，厂商密钥不会写入浏览器存储。

项目最初基于 [DeepSeek 官方聊天示例](https://deepseek-ai.github.io/chat-demo/)扩展，目前已经维护独立的桌面产品代码与发布历史。

## 0.9.9 更新摘要

- 按住说话快捷键支持任意单键和组合键，录制提示不会撑出设置界面。
- 移除快捷键旁的恢复默认按钮，说明文字改为随当前绑定动态显示。
- 移除模型分类和麦克风测试卡片的蓝色装饰边框。

## 0.9.8 更新摘要

- “模型与对话”重组为对话与模型、语音识别和媒体生成，减少长页面滚动。
- 语音识别支持 DeepSeek、OpenAI 兼容云端 API 和 CapsWriter 本机服务；配置集中在独立弹窗，并可在设置中用麦克风测试。
- 语音输入可用于对话、图片、音频和视频生成；新增可自定义的按住说话快捷键，默认使用空格，输入框中短按仍正常输入空格。
- 设置与语音配置弹窗只能通过右上角关闭，避免点击遮罩或按 Esc 导致误关闭。
- 快捷键说明移至“快捷键”页，帮助正文保持简洁并新增实时搜索。

## 快速开始

无需从源码构建时，请打开 [GitHub 最新版本](https://github.com/Lonlytree-Graydog/ChatDeepSeek/releases/latest)，下载 Windows 安装器。

准备 Node.js 22.12+ 和 pnpm 12.6.0：

```sh
git clone https://github.com/Lonlytree-Graydog/ChatDeepSeek.git
cd ChatDeepSeek
pnpm install
pnpm dev:server
```

另开一个终端运行 `pnpm dev`，然后打开 http://localhost:8090 。开发服务器会把 `/api` 代理到监听 3000 端口的本地后端。

构建并启动正式版本：

```sh
pnpm build
pnpm start
```

产物位于 `dist/`，打开 http://127.0.0.1:3000 。`server.js` 负责托管构建产物、代理 `/api/*` 到 `api.deepseek.com`，并把 API Key 保存到 `.data/settings.json`。如果没有本地配置，可改用 `DEEPSEEK_API_KEY` 环境变量。

## Windows 桌面版

预构建的 Windows x64 安装器可从 [GitHub Releases](https://github.com/Lonlytree-Graydog/ChatDeepSeek/releases) 下载。当前版本提供安装器，并在发布说明中列出 SHA-256。

从源码启动桌面版：

```sh
pnpm desktop
```

生成 Windows 解包版、便携版或安装器：

```sh
pnpm desktop:pack
pnpm desktop:dist
pnpm desktop:installer
```

桌面构建输出到 `release-electron/`：便携版为 `ChatDeepSeek-0.9.9-x64.exe`，安装器为 `ChatDeepSeek-Setup-0.9.9-x64.exe`。Electron 会在稳定的本地 Origin 启动内置后端并加载构建产物，API Key 保存在 Electron 用户数据目录，不再进入浏览器存储。应用和 EXE 使用 DeepSeek 官方 `fe-static.deepseek.com` 提供的 512×512 图标。

已发布版本不可覆盖。请从 GitHub Releases 获取当前稳定版；每个版本都保留对应的源码标签和 Windows 二进制文件。

Windows 桌面版默认统一使用 `%APPDATA%\ChatDeepSeek` 作为共享数据位置，对话、附件、生成媒体、本地设置和 API Key 都保存在这里。设置 → 数据与存储会显示完整路径，并支持选择其他目录；选择空目录后点击“迁移并重启”，应用会在 Chromium 重新打开数据库前复制当前数据，然后自动重启。已有 ChatDeepSeek 数据的目录会直接复用，原目录会保留以便回退。首次升级还会自动沿用已有 IndexedDB 的 Origin，避免端口变化后丢失旧数据。

## ComfyUI 测试功能

> [!WARNING]
> ComfyUI 支持目前为测试功能，且仅限文生图。不同 ComfyUI 版本之间的工作流兼容性可能不同。

在设置 → 模型与对话 → ComfyUI 兼容层中，填写可信的本地 ComfyUI 地址并导入 API 格式工作流。之后在图片模式中选择 ComfyUI 和工作流即可；输出尺寸和批量行为由工作流控制。请不要在缺少身份认证和网络防护的情况下将 ComfyUI 暴露到公网。

## 功能亮点

- 多会话、自动标题、重命名与删除；编辑提问、重新生成和切换消息分支。会话菜单支持重命名、置顶/取消置顶、多选和删除；多选模式支持批量置顶、取消置顶、全选和永久删除。侧边栏带收起/展开动画，`Ctrl K` 可搜索标题、消息正文和附件名。
- 流式回答、深度思考、智能搜索、链接阅读与来源引用；支持停止和符合条件的继续生成。
- 可选开启 10–20 字 AI 问候语，在 08:00、12:00、18:00、22:00 四个时段更新并按当前时段缓存；可在设置中重新生成，并会明确提示可能产生 API 费用。
- 在独立编辑弹窗中配置文本对话全局提示词；保存后会附加到后续文本请求并计入上下文用量，不影响媒体生成或 AI 问候语。
- 在“模型与对话”中编辑或直接删除已保存的 DeepSeek API Key；删除后立即回到空输入框，不会移除对话、媒体厂商密钥或其他设置。
- 附件上传、粘贴与拖拽，语音输入和回复朗读；移动端录音时输入框首行显示实时频谱。
- 输入框底部的 Harness 可手动切换图片、音频或视频厂商、模型；媒体厂商使用兼容 OpenAI Images、Audio Speech 或异步 Videos 的接口。生成过程直接显示在当前对话中，成功结果同时自动保存到本地媒体库。
- 在“模型与对话”中配置后，可使用测试功能的 ComfyUI 文生图厂商；详见 [ComfyUI 测试功能](#comfyui-测试功能)。
- 智谱 / BigModel 的 CogVideoX 视频厂商会自动使用其 `/videos/generations` 与 `/async-result/{id}` 原生任务流程。
- MiniMax-H3 视频厂商会使用 v2 `content` 请求体、路径式 `query/video_generation` 轮询和返回的 CDN 地址；其他 MiniMax 厂商继续沿用原有视频流程。
- MiniMax 的 `speech-*` 音频模型会使用原生 `/v1/t2a_v2` 语音流程；其他音频厂商继续沿用兼容 OpenAI 的 `/audio/speech` 流程。
- 对话内和媒体库中的图片都支持点击放大预览。
- 图片全屏预览支持靠近左右边缘显示的上一张/下一张按钮、方向键切换、滚轮缩放、拖动查看、一键重置缩放，以及向左/向右旋转 90°；Mermaid 图表预览保持原有缩放和拖动功能。
- 一次可选择生成 1–4 个独立图片或视频。成功结果会分别显示在对话中，并逐个自动保存到媒体库；部分失败不会丢弃已经生成成功的结果。
- 图片和视频分辨率可直接在对话选择栏中选择预设，或填写自定义宽 × 高；视频厂商还可配置默认时长和 MP4/WebM 偏好。
- 媒体模式、厂商、模型、音色、数量和图片/视频分辨率会按对话分别记忆；切换对话或重启应用后恢复该对话上一次的选择。
- 需要更多纵向输入空间时可收起底部媒体控制栏；收起后媒体类型图标位于左侧，仅显示图标的媒体库按钮紧邻发送按钮。
- 媒体库按钮与发送按钮之间显示动态上下文环，实时估算下一次 DeepSeek 请求的上下文占比；默认使用紧凑的 24px 空心环，可在“外观与语言”中切换为带百分比的 34px 环。点击可直接打开上下文看板。
- 上下文看板以服务端提示词用量作为总量，将消息组成明确标记为本地估算，并用“工具/服务端”类别和缓存读取量解释常见差额。
- DeepSeek 上下文达到 80% 时会在下一次发送前自动压缩较早轮次，保留最近原文，并把旧对话整理成结构化检查点。摘要调用失败时会改用本地抽取式摘要，不阻断当前对话。
- 媒体库顶部分为“视频”“图片”“音频”三栏，每页按最新生成优先排列，并使用始终可见的滚动条。“仅显示媒体”模式不显示文字标签；“显示文字标签”模式完整展示提示词、厂商和模型信息。
- Markdown、代码高亮、KaTeX 公式和 Mermaid 图表；兼容汉字后紧跟中文引号或括号的加粗写法。
- 生成的 HTML 代码块支持隔离沙箱预览；右侧问题导航默认收起，悬停展开并可点击跳转到对应用户提问。
- 简体中文与英文、浅色与深色主题、移动端布局、位置设置、历史导入导出。
- 设置分为外观与语言、模型与对话、快捷键、上下文、数据与存储、帮助、关于七栏；可配置的 `Ctrl+Alt` 快捷键用于循环切换输入模式。媒体厂商 API 位于“模型与对话”，上下文看板显示窗口占用、组成、最近请求和自动压缩状态，媒体库显示方式位于“外观与语言”。
- 新增“帮助”栏，集中说明快速开始、API 配置、个性化功能、文件与媒体功能、快捷键和数据位置。
- 图片尺寸、音频格式、视频时长/格式和默认音色可按厂商配置；GLM 兼容地址默认使用 `wav + female`，其他 OpenAI 兼容地址默认使用 `mp3 + alloy`。
- 音频厂商可配置可用音色列表；输入框 Harness 可在每次生成前手动切换音色，所选音色会随生成结果一起保存和展示。

## 文件预览

点击已发送的附件，可在对话右侧打开只读预览。预览直接读取本机已经保存的原件，不会为了显示而再次上传，也不会修改文件内容。

- **PDF 与 Office：** 支持 32 MB 以内的 PDF、DOC/DOCX、XLS/XLSX 和 PPT/PPTX。Office 文件由开源浏览器引擎渲染；复杂文档可能因字体替换或功能差异改变版式。密码保护、文件损坏或暂不支持的版式只会在预览栏中报错，不影响继续对话。
- **文本与代码：** 常见纯文本和源代码文件以文本方式查看，支持 2 MB 以内的 UTF-8、UTF-16 和 GB18030 内容。HTML 仅显示源码，不会执行。
- **图片：** 上传的图片继续使用已有的全屏放大、拖动和旋转查看。
- **回复文件：** 开启后，回复从生成开始保持文件卡片，正文不展开；思考过程可显示，也可开启“收起思考过程”默认隐藏，点击标题仍可展开。完成后可预览，下载沿用卡片名称。回复内的 HTML 预览在同栏打开，返回 Markdown 时保留滚动位置。
- **模型命名：** 默认按标题或首句命名；开启“模型生成回复标题”后，只为新完成回复额外请求 DeepSeek，可能产生用量，失败会沿用本地名称。

当前不开放 SVG 渲染、可编辑 Office 文档、Office 宏格式、RTF/OpenDocument、电子书、压缩包及其他专业格式。导入的历史附件如果没有保存本机原件，可以保留文件信息，但无法预览。

## 安全与稳定性

桌面窗口启用上下文隔离和渲染沙箱并禁用 Node；权限只开放本地音频与全屏，外部导航仅以 HTTP/HTTPS 交给系统浏览器。附件预览使用本地原件，HTML 预览在无应用同源权限的沙箱中运行。静态页面与资源设置抑制类型嗅探、引用来源和框架嵌入的安全响应头；带哈希资源长期缓存，未带版本的文件预览 Worker 与运行时每次重新验证。

会进入应用产物的渲染库（KaTeX、Mermaid、DOMPurify、lodash-es）已更新到安全版本。自动依赖审计仍会报告 `electron-builder` 的 `tar`、`glob`、`minimatch` 传递告警；这些工具不会进入安装目录，修复需要跨主版本覆盖，因此暂不强制升级，待打包器上游兼容版本发布后处理。

## 数据

API Key 只由本地后端保存在 `.data/settings.json`，或通过 `DEEPSEEK_API_KEY` 环境变量提供，不写入浏览器存储。其他设置保存在 localStorage，会话及附件原件保存在 IndexedDB，本地数据按浏览器用户配置和站点源（origin）隔离。发送对话、上传附件和使用语音功能时，相应内容会经本地后端提交给 DeepSeek。

已保存的 DeepSeek API Key 可在“模型与对话”中编辑或直接删除。删除只会移除本地后端保存的 Key，不会移除对话、媒体厂商密钥或其他设置，也不会修改 `DEEPSEEK_API_KEY` 环境变量回退。

测试功能的 ComfyUI 地址和导入的 API 工作流单独保存在数据目录的 `comfyui.json`，与现有媒体厂商配置隔离。文生图任务由本地后端提交到所配置的 ComfyUI 服务。

设置中的历史导入导出使用 ZIP 格式。导入会在确认并校验成功后替换全部本地会话和附件；导出包含会话与本地可用的图片原件，不包含 API Key、设置或非图片附件原件。格式与保留范围见[历史导入导出](src/services/chat/history/README.md)。

设置 → 数据管理 → 删除所有对话，会在确认后清空全部本地会话、附件原件和未发送的草稿，停止正在生成的回复并回到新对话。API Key 和其他设置保留，已上传到 API 服务的文件不受影响。

## 开发

| 命令                     | 用途                              |
| ------------------------ | --------------------------------- |
| `pnpm dev`               | 启动前端开发服务器                |
| `pnpm dev:server`        | 启动本地 API 与后端               |
| `pnpm build`             | 构建到 `dist/`                    |
| `pnpm start`             | 托管构建产物并代理 API            |
| `pnpm desktop`           | 构建并启动 Electron 桌面版        |
| `pnpm desktop:pack`      | 构建 Windows 解包版               |
| `pnpm desktop:dist`      | 构建 Windows 便携版               |
| `pnpm desktop:installer` | 构建 Windows 安装器               |
| `pnpm test`              | 运行自动化测试                    |
| `pnpm type`              | TypeScript 类型检查               |
| `pnpm lint`              | oxlint 检查                       |
| `pnpm format`            | oxfmt 格式化                      |
| `pnpm format:check`      | 只检查格式，不写入文件            |
| `pnpm verify`            | 运行版本、格式、类型、lint 与测试 |
| `pnpm version:check`     | 检查版本与 Changelog 一致性       |
| `pnpm version:bump`      | 准备下一个发布版本                |

修改代码前请阅读 [CONTRIBUTING.md](CONTRIBUTING.md)；分支、提交、标签和桌面版发布规则见[版本管理方案](docs/version-management.md)。发布候选必须通过 `pnpm verify && pnpm build`，已发布标签不得移动。

[rspack.config.ts](rspack.config.ts) 默认使用同源 `/api` 前缀，并在开发时代理到 `http://127.0.0.1:3000`。

聊天默认使用 `deepseek-flash`，通过 Anthropic 兼容的 Messages / Files API 通信；语音使用 ASR / TTS 接口。请求使用搜索、链接阅读、标题和 `latest_reminder` 等扩展，接入服务需支持相应能力。附件实际支持的格式以服务端校验为准。

```text
src/
  app/                 应用布局、主题与全局样式
  components/          聊天、设置、Markdown 等界面组件
  i18n/                中英文文案
  services/
    api/               API 请求、SSE 与协议类型
    chat/              会话、消息分支、本地存储与历史导入导出
    markdown/          Markdown 解析、代码高亮与图表
    speech/            录音与朗读
  utils/               通用工具
```

## 许可证

[MIT](LICENSE)。构建会将许可证复制到 `dist/LICENSE`，分发时请一并保留；第三方依赖遵循各自的许可证。
