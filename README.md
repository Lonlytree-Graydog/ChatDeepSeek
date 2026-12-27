# ChatDeepSeek

**A local-first DeepSeek workspace for conversations, media generation, and long-running context.**

[简体中文](README.zh-CN.md) · [Latest release](https://github.com/Lonlytree-Graydog/ChatDeepSeek/releases/latest) · [Contributing](CONTRIBUTING.md) · [Report an issue](https://github.com/Lonlytree-Graydog/ChatDeepSeek/issues)

[![CI](https://github.com/Lonlytree-Graydog/ChatDeepSeek/actions/workflows/ci.yml/badge.svg)](https://github.com/Lonlytree-Graydog/ChatDeepSeek/actions/workflows/ci.yml)
[![Latest release](https://img.shields.io/github/v/release/Lonlytree-Graydog/ChatDeepSeek)](https://github.com/Lonlytree-Graydog/ChatDeepSeek/releases/latest)
[![License: MIT](https://img.shields.io/github/license/Lonlytree-Graydog/ChatDeepSeek)](LICENSE)

ChatDeepSeek is a Windows desktop app and locally hosted web app built with React, TypeScript, and Node.js. It brings DeepSeek conversations together with image, audio, and video generation, rich content previews, and automatic context management. A local backend handles API requests, so provider credentials are never written to browser storage.

This project began as an extension of the [original DeepSeek chat demo](https://deepseek-ai.github.io/chat-demo/) and now maintains its own desktop-focused codebase and release history.

## Current release: v1.9.17

[ChatDeepSeek v1.9.17](https://github.com/Lonlytree-Graydog/ChatDeepSeek/releases/tag/v1.9.17) refines search results:

- Search results now share one compact vertical list; entries with images keep their source text on the left and place the thumbnail on the right.
- Each thumbnail frame follows the image's intrinsic aspect ratio instead of reserving a fixed landscape frame, with a little extra height for portrait images.
- Citation-marker hover now highlights and smoothly reveals both image and non-image results while respecting reduced-motion settings.
- Unavailable thumbnails disappear cleanly and leave the normal source-card layout.

See the [bilingual v1.9.17 release notes](docs/releases/v1.9.17.md) for download names and SHA-256 values.

## Quick start

To install without building from source, open the [latest GitHub release](https://github.com/Lonlytree-Graydog/ChatDeepSeek/releases/latest) and download the Windows installer.

Install Node.js 22.12+ and pnpm 12.6.0, then run:

```sh
git clone https://github.com/Lonlytree-Graydog/ChatDeepSeek.git
cd ChatDeepSeek
pnpm install
pnpm dev:server
```

In a second terminal, run `pnpm dev` and open http://localhost:8090. The development server proxies `/api` to the local backend on port 3000.

To build and run the production version:

```sh
pnpm build
pnpm start
```

The output is written to `dist/`. Open http://127.0.0.1:3000. `server.js` serves the built files, handles LM Studio and Strata routes locally, proxies the remaining DeepSeek `/api/*` routes to `api.deepseek.com`, and saves the API key in `.data/settings.json`. If no saved key exists, `DEEPSEEK_API_KEY` is used as a fallback environment variable.

## Windows desktop app

Prebuilt Windows x64 installers and portable executables are available from [GitHub Releases](https://github.com/Lonlytree-Graydog/ChatDeepSeek/releases). The current release includes both binaries and their SHA-256 values in the release notes. The local release build is not Authenticode-signed, so Windows may show an unknown-publisher warning.

Run the desktop app from source:

```sh
pnpm desktop
```

Create an unpacked Windows build, portable EXE, or installer:

```sh
pnpm desktop:pack
pnpm desktop:dist
pnpm desktop:installer
```

Desktop builds are written to `release-electron/`. The portable executable is `ChatDeepSeek-1.9.17-x64.exe` and the Windows installer is `ChatDeepSeek-Setup-1.9.17-x64.exe`. Electron starts the included backend on a stable loopback origin, loads the built frontend from that backend, and stores API keys in the Electron user-data directory instead of the browser. The app and EXE use DeepSeek's official 512×512 icon from `fe-static.deepseek.com`.

Published versions are immutable. Use GitHub Releases for the current stable download; each release keeps its own tagged source and Windows binaries.

On Windows, all desktop versions use `%APPDATA%\\ChatDeepSeek` as the shared default data location. Chats, attachments, generated media, local settings, and API keys live below that directory. Settings → Data & storage shows the exact path and allows selecting another directory. After choosing an empty directory, “Migrate & restart” copies the current data before Chromium reopens the database and restarts the app automatically. An existing ChatDeepSeek data directory is reused directly, and the original directory is kept as a safe fallback. The desktop build also preserves the existing browser origin on first upgrade, so IndexedDB data remains readable.

## ComfyUI test provider

> [!WARNING]
> ComfyUI support is experimental and currently limited to text-to-image. Compatibility can vary between ComfyUI versions.

In Settings → Models & chat → Media generation → ComfyUI compatibility layer, save a trusted local ComfyUI URL and import an API-format workflow. Then select ComfyUI and a workflow in image mode; output size and batch behavior are controlled by that workflow. Do not expose ComfyUI to the public internet without your own authentication and network protection.

## Feature overview

### Conversations and context

- Multiple conversations with automatic titles, rename, pin, multi-select delete, message branches, edit, and regenerate; the sidebar collapses and `Ctrl+K` searches titles, content, and attachment names.
- Streaming replies, deep thinking, smart search, link reading, and source citations, with stop and eligible continue actions. DeepSeek Flash enables the full web-tool set; V4 Pro requests are filtered through its capability profile and disable unsupported controls.
- Search results share one vertical source list. Image entries pair their source text with a compact, aspect-preserving thumbnail on the right, unavailable thumbnails leave the normal card layout, and citation hover highlights and smoothly reveals both image and non-image results.
- LM Studio settings can hold multiple configured models, each with its own context window and image capability. The chat composer switches directly between DeepSeek and every configured local model; the current selection is stored locally, carried into new conversations, and restored after restarting the app. A dot beside the LM Studio settings title shows whether the configured service is reachable. LM Studio supports plain text and, for vision-enabled models, PNG/JPEG image input. It does not receive general documents, DeepSeek thinking data, attachment IDs, or server-side search tools; failed requests do not switch providers automatically.
- Strata is a separate local text engine. Its default OpenAI-compatible address is `http://127.0.0.1:8080/v1`. Loading its model list imports context windows and image-input modalities, while keeping both editable. When Strata authentication is enabled, settings can store an optional API Key in the local backend without returning it to the interface. Strata models and saved chat targets are independent from LM Studio, and DeepSeek tools, attachment IDs, and server-side search data are not sent to Strata.
- Optional 10–20 character time-based AI greetings generated by the provider selected for a new chat, using DeepSeek flash or the selected LM Studio / Strata model, plus a global text prompt, model-generated reply titles, and configurable document parsing. Paid features disclose their extra API usage.
- A live context ring tracks the next request for the selected text model and opens the Context dashboard. At 80%, older turns are compacted into a checkpoint while recent messages stay verbatim; LM Studio, Strata, and failed DeepSeek summaries use local extraction.

### Voice input

- Speech input works for chat, image, audio, and video generation. The configuration dialog offers DeepSeek, an OpenAI-compatible cloud API, or local CapsWriter and includes a microphone test.
- Hold-to-talk accepts any single key or modifier chord, supports tap-for-Space behavior, and works across all composer modes.
- The local CapsWriter bridge uses a loopback WebSocket, requires no DeepSeek API Key, and never silently falls back to a cloud provider. Recording shows a mobile spectrum, and replies can be read aloud.

### Media generation and library

- The composer harness selects image, audio, and video providers, models, voices, counts, and resolutions per conversation. Progress appears inline, and successful results enter the local media library.
- Generate up to four independent images or videos; partial failures preserve successful items. Providers include OpenAI-compatible endpoints and native BigModel and MiniMax task flows.
- The media library groups Video, Image, and Audio newest-first and can show media only or full prompt/provider/model labels. Experimental ComfyUI provides workflow-driven text-to-image; see [ComfyUI test provider](#comfyui-test-provider).
- Images support full-screen navigation, wheel zoom, pan, reset, and 90-degree rotation. The media controls can collapse to recover vertical writing space.

### Content, settings, and interface

- Markdown, syntax highlighting, KaTeX, Mermaid, sandboxed HTML previews, and question navigation.
- Models & chat is divided into Chat & model, Speech recognition, and Media generation; other settings cover appearance, shortcuts, context, data, help, and about.
- Shortcuts manages configurable mode and hold-to-talk bindings and lists fixed search, send, new-line, and Escape actions. Help keeps concise topics and provides live search.
- Simplified Chinese and English, light and dark themes, mobile layouts, location context, and ZIP import/export for conversations and local image originals.

## File preview

Click a sent attachment to open a read-only preview beside the conversation. The preview reads the original file already stored on this device; it does not upload the file again or change its contents.

- **PDF and Office:** PDF, DOC/DOCX, XLS/XLSX, and PPT/PPTX are supported up to 32 MB. Office files are rendered by open-source browser engines and may show font substitutions or layout differences for complex documents. Password-protected, damaged, or unsupported layouts fail inside the preview pane without interrupting the chat.
- **Text and code:** Common plain-text and source-code files open as text for UTF-8, UTF-16, and GB18030 input up to 2 MB. HTML is shown as source and is not executed.
- **Images:** Uploaded images keep the existing full-screen viewer with zoom, pan, and rotation.
- **Replies as files:** Replies stay folded in file form from generation start. Thinking can remain visible or be collapsed by default with its title still expandable. Completed cards open as previews, downloads use the card name, and HTML previews open in the same pane and preserve Markdown scroll position when returning.
- **Model naming:** Default names come from the heading or opening sentence. With model-generated reply titles enabled, each newly completed reply uses the same DeepSeek, LM Studio, or Strata model that produced it for one extra title request. When both a conversation name and reply file title are needed, local engines combine them into one request for services limited to one concurrent request. DeepSeek may incur extra API usage, while LM Studio and Strata stay local; failures fall back to the local name.

The preview scope intentionally excludes SVG rendering, editable Office documents, Office macro formats, RTF/OpenDocument, ebooks, archives, and other specialist formats. An imported attachment without a locally stored original can show its file details but cannot be previewed.

## Security and stability

The desktop window uses context isolation and renderer sandboxing with Node disabled. Permissions are limited to local audio and fullscreen, and external navigation is passed to the system browser only for HTTP/HTTPS URLs. Attachment previews use local originals, and HTML previews run in a sandbox without app-origin access. Static pages and assets set headers against MIME sniffing, referrer leakage, and framing; hashed assets stay immutable-cached, while unversioned file-preview Workers and runtimes revalidate on every load.

Rendering libraries shipped into the app (KaTeX, Mermaid, DOMPurify, and lodash-es) have been updated to fixed versions. Automated dependency audit still reports `tar`, `glob`, and `minimatch` advisories through the build-only `electron-builder` toolchain. Those tools are not installed with the app, and the required fixes cross major versions, so they are tracked rather than force-overridden until compatible builder releases are available.

## Data and storage

DeepSeek, speech-compatible cloud, media-provider, and optional Strata credentials are stored only by the local backend, not in browser storage; a DeepSeek key may also come from `DEEPSEEK_API_KEY`. Other settings, including the current DeepSeek/LM Studio/Strata model choice, are stored in localStorage. Conversations and original attachments are stored in IndexedDB, isolated by browser profile and site origin. DeepSeek attachments upload only when a DeepSeek request is sent. LM Studio and Strata images travel only from the local backend to their configured loopback services and never use DeepSeek Files API. Speech recognition routes to DeepSeek, the compatible API, or local CapsWriter according to the selected provider, while read-aloud uses DeepSeek TTS.

The saved DeepSeek API Key can be edited or deleted from Models & chat. Deleting it removes only the stored key from the local backend and does not remove conversations, media-provider credentials, or other settings; a `DEEPSEEK_API_KEY` environment fallback is not modified.

The experimental ComfyUI URL and imported API workflows are stored separately in the data directory's `comfyui.json`, isolated from the existing media provider configuration. Text-to-image jobs are submitted to the configured ComfyUI service by the local backend.

History import and export in Settings use ZIP archives. After confirmation and successful validation, importing replaces all local conversations and attachments. Exports include conversations and locally available original images, but exclude API keys, settings, and original non-image attachments. See the [history import/export documentation (Chinese)](src/services/chat/history/README.md) for the archive format and preservation details.

Settings → Data & storage → Delete all chats clears all local conversations, original attachments, and unsent drafts after confirmation. It stops ongoing replies and returns to a new chat. Your API keys and settings are preserved; files already uploaded to the API service are not deleted.

## Development

| Command                  | Description                           |
| ------------------------ | ------------------------------------- |
| `pnpm dev`               | Start the frontend development server |
| `pnpm dev:server`        | Start the local API and backend       |
| `pnpm build`             | Build into `dist/`                    |
| `pnpm start`             | Serve the built app and API           |
| `pnpm desktop`           | Build and launch the Electron app     |
| `pnpm desktop:pack`      | Build an unpacked Windows app         |
| `pnpm desktop:dist`      | Build a portable Windows EXE          |
| `pnpm desktop:installer` | Build a Windows installer             |
| `pnpm test`              | Run the automated test suite          |
| `pnpm type`              | Run TypeScript type checks            |
| `pnpm lint`              | Lint with oxlint                      |
| `pnpm format`            | Format with oxfmt                     |
| `pnpm format:check`      | Check formatting without writing      |
| `pnpm verify`            | Run version, format, type, lint, test |
| `pnpm version:check`     | Check version and Changelog alignment |
| `pnpm version:bump`      | Prepare the next release version      |

Read [CONTRIBUTING.md](CONTRIBUTING.md) before changing code. The [version and Git management plan (Chinese)](docs/version-management.md) defines branch, commit, tag, and desktop release rules. Release candidates must pass `pnpm verify && pnpm build`; published tags are immutable.

[rspack.config.ts](rspack.config.ts) uses the same-origin `/api` prefix by default and proxies it to `http://127.0.0.1:3000` during development.

DeepSeek chat uses `deepseek-flash` by default through Anthropic-compatible Messages / Files APIs. LM Studio and Strata chat use their OpenAI-compatible `/v1/chat/completions` streams and optional image content; they receive no DeepSeek tools, attachment IDs, or thinking signatures. Speech recognition uses DeepSeek, a compatible API, or local CapsWriter according to the selected provider; read-aloud uses DeepSeek TTS. DeepSeek request extensions for images, search, link reading, titles, and `latest_reminder` are emitted only when the selected model's capability profile allows them. DeepSeek attachment types are determined by server-side validation; local-engine image input is restricted to PNG/JPEG.

```text
src/
  app/                 Application layout, themes, and global styles
  components/          Chat, settings, Markdown, and other UI components
  i18n/                English and Chinese translations
  services/
    api/               API requests, SSE, and protocol types
    chat/              Conversations, message branches, storage, and history import/export
    markdown/          Markdown parsing, syntax highlighting, and diagrams
    speech/            Audio recording and read-aloud playback
  utils/               Shared utilities
```

## License

[MIT](LICENSE). The build copies the license to `dist/LICENSE`; include it when distributing the app. Third-party dependencies are subject to their own licenses.
