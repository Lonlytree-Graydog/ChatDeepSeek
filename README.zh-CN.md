# ChatDeepSeek

**本地优先的 DeepSeek 工作台，整合多轮对话、媒体生成与长上下文管理。**

[English](README.md) · [最新版本](https://github.com/Lonlytree-Graydog/ChatDeepSeek/releases/latest) · [参与贡献](CONTRIBUTING.md) · [反馈问题](https://github.com/Lonlytree-Graydog/ChatDeepSeek/issues)

[![CI](https://github.com/Lonlytree-Graydog/ChatDeepSeek/actions/workflows/ci.yml/badge.svg)](https://github.com/Lonlytree-Graydog/ChatDeepSeek/actions/workflows/ci.yml)
[![最新版本](https://img.shields.io/github/v/release/Lonlytree-Graydog/ChatDeepSeek)](https://github.com/Lonlytree-Graydog/ChatDeepSeek/releases/latest)
[![MIT 许可证](https://img.shields.io/github/license/Lonlytree-Graydog/ChatDeepSeek)](LICENSE)

ChatDeepSeek 是一个基于 React、TypeScript 和 Node.js 构建的 Windows 桌面应用，同时支持在本地托管 Web 版。它将 DeepSeek 多轮对话、图像 / 音频 / 视频生成、富内容预览和自动上下文压缩整合到一个工作台中。所有 API 请求都经过本地后端，厂商密钥不会写入浏览器存储。

项目最初基于 [DeepSeek 官方聊天示例](https://deepseek-ai.github.io/chat-demo/)扩展，目前已经维护独立的桌面产品代码与发布历史。

## 当前版本：v1.9.17

[ChatDeepSeek v1.9.17](https://github.com/Lonlytree-Graydog/ChatDeepSeek/releases/tag/v1.9.17) 优化了搜索结果：

- 搜索结果统一为紧凑的纵向列表；带图条目将来源文字保留在左侧，并把缩略图放在右侧。
- 每个缩略图边框都跟随图片自身的宽高比，不再预留统一的横向空框，同时为竖向图片略微增加高度。
- 悬停正文引用小上标时，图片与非图片结果都会同步高亮并平滑进入视野，同时尊重系统的减少动态效果设置。
- 无法显示的缩略图会直接消失，卡片自然恢复为普通来源布局。

下载文件名和 SHA-256 见 [v1.9.17 双语发布说明](docs/releases/v1.9.17.md)。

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

产物位于 `dist/`，打开 http://127.0.0.1:3000 。`server.js` 负责托管构建产物、在本地处理 LM Studio 与 Strata 路由、把其余 DeepSeek `/api/*` 请求代理到 `api.deepseek.com`，并把 API Key 保存到 `.data/settings.json`。如果没有本地配置，可改用 `DEEPSEEK_API_KEY` 环境变量。

## Windows 桌面版

预构建的 Windows x64 安装器和便携版可从 [GitHub Releases](https://github.com/Lonlytree-Graydog/ChatDeepSeek/releases) 下载。当前版本同时提供两个文件，并在发布说明中列出 SHA-256。当前本地构建未配置 Authenticode 代码签名，Windows 可能显示“未知发布者”提示。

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

桌面构建输出到 `release-electron/`：便携版为 `ChatDeepSeek-1.9.17-x64.exe`，安装器为 `ChatDeepSeek-Setup-1.9.17-x64.exe`。Electron 会在稳定的本地 Origin 启动内置后端并加载构建产物，API Key 保存在 Electron 用户数据目录，不再进入浏览器存储。应用和 EXE 使用 DeepSeek 官方 `fe-static.deepseek.com` 提供的 512×512 图标。

已发布版本不可覆盖。请从 GitHub Releases 获取当前稳定版；每个版本都保留对应的源码标签和 Windows 二进制文件。

Windows 桌面版默认统一使用 `%APPDATA%\ChatDeepSeek` 作为共享数据位置，对话、附件、生成媒体、本地设置和 API Key 都保存在这里。设置 → 数据与存储会显示完整路径，并支持选择其他目录；选择空目录后点击“迁移并重启”，应用会在 Chromium 重新打开数据库前复制当前数据，然后自动重启。已有 ChatDeepSeek 数据的目录会直接复用，原目录会保留以便回退。首次升级还会自动沿用已有 IndexedDB 的 Origin，避免端口变化后丢失旧数据。

## ComfyUI 测试功能

> [!WARNING]
> ComfyUI 支持目前为测试功能，且仅限文生图。不同 ComfyUI 版本之间的工作流兼容性可能不同。

在设置 → 模型与对话 → 媒体生成 → ComfyUI 兼容层中，填写可信的本地 ComfyUI 地址并导入 API 格式工作流。之后在图片模式中选择 ComfyUI 和工作流即可；输出尺寸和批量行为由工作流控制。请不要在缺少身份认证和网络防护的情况下将 ComfyUI 暴露到公网。

## 功能概览

### 对话与上下文

- 多会话、自动标题、重命名、置顶、多选删除、消息分支、编辑和重新生成；侧边栏可收起，`Ctrl K` 可搜索标题、正文和附件名。
- 流式回答、深度思考、智能搜索、链接阅读与来源引用；支持停止和符合条件的继续生成。DeepSeek Flash 开启完整联网工具；V4 Pro 请求会根据能力表过滤，并禁用当前不支持的入口。
- 搜索结果统一使用纵向来源列表：带图条目在左侧来源文字旁显示保持原始宽高比的右侧紧凑缩略图，无法显示的缩略图会保留普通卡片布局；悬停引用时会高亮并平滑定位所有图片与非图片结果。
- LM Studio 可配置多个本地模型，并分别设置上下文窗口和图片能力；对话输入框可直接在 DeepSeek 和各本地模型之间切换，当前选择会保存在本地，新建对话继续使用同一选择，应用重启后也会恢复。LM Studio 设置标题旁的圆点会指示配置的服务是否可访问。LM Studio 支持普通文本，并可为视觉模型启用 PNG/JPEG 图片输入；不接收通用文档、DeepSeek 思考信息、附件 ID 或服务端搜索工具，也不会在请求失败后自动替接。
- Strata 是独立的本地文本引擎，默认连接 `http://127.0.0.1:8080/v1`。读取模型时会带入 Strata 公布的上下文窗口和图片输入模态，模型仍可手动调整；服务启用认证时可保存可选 API Key，密钥只由本地后端持有且不会返回界面。Strata 连接、模型配置和会话选择与 LM Studio 分开保存，也不会接收 DeepSeek 工具、附件 ID 或服务端搜索数据。
- 可选 10–20 字分时 AI 问候语，跟随新对话当前选择的供应商，由 DeepSeek flash 或所选 LM Studio / Strata 本地模型生成；另提供全局文本提示词、模型生成回复标题和文档解析模式，均可按需启用并提示额外用量。
- 动态上下文环展示下一次所选文本请求的占用比例，点击打开上下文看板。达到 80% 时自动压缩较早轮次，保留最近原文；DeepSeek 摘要失败或使用 LM Studio、Strata 时改用本地摘要。

### 语音输入

- 对话、图片、音频和视频生成输入框均可语音输入；识别来源可在独立配置弹窗中选择 DeepSeek、OpenAI 兼容云端 API 或 CapsWriter 本机，并可直接用麦克风测试。
- 按住说话可设置任意单键或组合键；支持短按输入空格、长按说话，以及离开文字输入区域后的单键触发。
- 本机 CapsWriter 使用回环 WebSocket，不要求 DeepSeek API Key；本机失败时不会自动回退云端。移动端录音时显示实时频谱，回答可朗读。

### 媒体生成与媒体库

- 输入框 Harness 可切换图片、音频和视频厂商、模型、音色、数量与分辨率；设置按对话保存，生成过程显示在对话中，成功结果自动进入媒体库。
- 图片和视频一次可生成 1–4 个独立结果，部分失败不会丢弃成功项；厂商支持 OpenAI 兼容接口以及 BigModel、MiniMax 等原生任务流程。
- 媒体库分为视频、图片、音频三页并按最新优先排列，可切换仅显示媒体或完整提示词、厂商与模型标签。测试版 ComfyUI 只提供工作流驱动的文生图，详见 [ComfyUI 测试功能](#comfyui-测试功能)。
- 图片支持全屏放大、左右切换、滚轮缩放、拖动、重置和 90° 旋转；需要更多输入空间时可收起媒体控制栏。

### 内容、设置与界面

- Markdown、代码高亮、KaTeX、Mermaid、隔离沙箱 HTML 预览和问题导航；可打开图片查看器。
- “模型与对话”分为对话与模型、语音识别和媒体生成；设置还包含外观、快捷键、上下文、数据、帮助和关于。
- 快捷键页同时管理可配置的输入模式和按住说话快捷键，并列出搜索、发送、换行和 Esc 等固定快捷键。帮助页提供按当前功能整理的简短主题与实时搜索。
- 支持简体中文、英文、浅色/深色主题、移动端布局、位置上下文以及会话和图片附件的 ZIP 导入导出。

## 文件预览

点击已发送的附件，可在对话右侧打开只读预览。预览直接读取本机已经保存的原件，不会为了显示而再次上传，也不会修改文件内容。

- **PDF 与 Office：** 支持 32 MB 以内的 PDF、DOC/DOCX、XLS/XLSX 和 PPT/PPTX。Office 文件由开源浏览器引擎渲染；复杂文档可能因字体替换或功能差异改变版式。密码保护、文件损坏或暂不支持的版式只会在预览栏中报错，不影响继续对话。
- **文本与代码：** 常见纯文本和源代码文件以文本方式查看，支持 2 MB 以内的 UTF-8、UTF-16 和 GB18030 内容。HTML 仅显示源码，不会执行。
- **图片：** 上传的图片继续使用已有的全屏放大、拖动和旋转查看。
- **回复文件：** 开启后，回复从生成开始保持文件卡片，正文不展开；思考过程可显示，也可开启“收起思考过程”默认隐藏，点击标题仍可展开。完成后可预览，下载沿用卡片名称。回复内的 HTML 预览在同栏打开，返回 Markdown 时保留滚动位置。
- **模型命名：** 默认按标题或首句命名；开启“模型生成回复标题”后，新完成回复会按该回答实际使用的模型额外请求 DeepSeek、LM Studio 或 Strata。DeepSeek 可能产生额外 API 用量，LM Studio 与 Strata 只调用本机模型；当会话名称和回复标题同时需要生成时，本地引擎会合并为一次请求以兼容单并发服务。失败会沿用本地名称。

当前不开放 SVG 渲染、可编辑 Office 文档、Office 宏格式、RTF/OpenDocument、电子书、压缩包及其他专业格式。导入的历史附件如果没有保存本机原件，可以保留文件信息，但无法预览。

## 安全与稳定性

桌面窗口启用上下文隔离和渲染沙箱并禁用 Node；权限只开放本地音频与全屏，外部导航仅以 HTTP/HTTPS 交给系统浏览器。附件预览使用本地原件，HTML 预览在无应用同源权限的沙箱中运行。静态页面与资源设置抑制类型嗅探、引用来源和框架嵌入的安全响应头；带哈希资源长期缓存，未带版本的文件预览 Worker 与运行时每次重新验证。

会进入应用产物的渲染库（KaTeX、Mermaid、DOMPurify、lodash-es）已更新到安全版本。自动依赖审计仍会报告 `electron-builder` 的 `tar`、`glob`、`minimatch` 传递告警；这些工具不会进入安装目录，修复需要跨主版本覆盖，因此暂不强制升级，待打包器上游兼容版本发布后处理。

## 数据

DeepSeek、语音兼容云端 API、媒体厂商和 Strata 的可选 API Key 只由本地后端保存，不写入浏览器存储；DeepSeek Key 也可通过 `DEEPSEEK_API_KEY` 提供。其他设置（包括当前 DeepSeek / LM Studio / Strata 模型选择）保存在 localStorage，会话及附件原件保存在 IndexedDB，本地数据按浏览器用户配置和站点源（origin）隔离。只有发送 DeepSeek 请求时才上传附件；LM Studio 与 Strata 图片只会从本地后端发送到所配置的回环服务，不使用 DeepSeek Files API。语音识别按所选方案发送到 DeepSeek、兼容 API 或本机 CapsWriter，朗读使用 DeepSeek TTS。

已保存的 DeepSeek API Key 可在“模型与对话”中编辑或直接删除。删除只会移除本地后端保存的 Key，不会移除对话、媒体厂商密钥或其他设置，也不会修改 `DEEPSEEK_API_KEY` 环境变量回退。

测试功能的 ComfyUI 地址和导入的 API 工作流单独保存在数据目录的 `comfyui.json`，与现有媒体厂商配置隔离。文生图任务由本地后端提交到所配置的 ComfyUI 服务。

设置中的历史导入导出使用 ZIP 格式。导入会在确认并校验成功后替换全部本地会话和附件；导出包含会话与本地可用的图片原件，不包含 API Key、设置或非图片附件原件。格式与保留范围见[历史导入导出](src/services/chat/history/README.md)。

设置 → 数据与存储 → 删除所有对话，会在确认后清空全部本地会话、附件原件和未发送的草稿，停止正在生成的回复并回到新对话。API Key 和其他设置保留，已上传到 API 服务的文件不受影响。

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

DeepSeek 对话默认使用 `deepseek-flash`，通过 Anthropic 兼容的 Messages / Files API 通信；LM Studio 与 Strata 对话都使用本机服务的 OpenAI 兼容 `/v1/chat/completions` 流和可选图片内容，不接收 DeepSeek 工具、附件 ID 或思考签名。语音识别按所选方案调用 DeepSeek、兼容 API 或本机 CapsWriter，朗读使用 DeepSeek TTS。DeepSeek 的图片、搜索、链接阅读、标题和 `latest_reminder` 等请求扩展，只会在当前模型能力允许时发送。DeepSeek 附件格式由服务端校验，本地引擎图片首期只允许 PNG/JPEG。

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
