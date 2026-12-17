# ChatDeepSeek

**A local-first DeepSeek workspace for conversations, media generation, and long-running context.**

[简体中文](README.zh-CN.md) · [Latest release](https://github.com/Lonlytree-Graydog/ChatDeepSeek/releases/latest) · [Contributing](CONTRIBUTING.md) · [Report an issue](https://github.com/Lonlytree-Graydog/ChatDeepSeek/issues)

[![CI](https://github.com/Lonlytree-Graydog/ChatDeepSeek/actions/workflows/ci.yml/badge.svg)](https://github.com/Lonlytree-Graydog/ChatDeepSeek/actions/workflows/ci.yml)
[![Latest release](https://img.shields.io/github/v/release/Lonlytree-Graydog/ChatDeepSeek)](https://github.com/Lonlytree-Graydog/ChatDeepSeek/releases/latest)
[![License: MIT](https://img.shields.io/github/license/Lonlytree-Graydog/ChatDeepSeek)](LICENSE)

ChatDeepSeek is a Windows desktop app and locally hosted web app built with React, TypeScript, and Node.js. It brings DeepSeek conversations together with image, audio, and video generation, rich content previews, and automatic context management. A local backend handles API requests, so provider credentials are never written to browser storage.

This project began as an extension of the [original DeepSeek chat demo](https://deepseek-ai.github.io/chat-demo/) and now maintains its own desktop-focused codebase and release history.

## What changed in 0.9.9

- Hold-to-talk shortcuts accept any single key or modifier chord, and recorder feedback stays within the settings column.
- The shortcut reset buttons were removed, and explanations now follow the current binding instead of naming a default.
- Blue decorative outlines were removed from model categories and the microphone test card.

## What changed in 0.9.8

- Models & chat is organized into Chat & model, Speech recognition, and Media generation areas to reduce long-page scrolling.
- Speech recognition supports DeepSeek, an OpenAI-compatible cloud API, and local CapsWriter; configuration is grouped in a dedicated dialog with a built-in microphone test.
- Voice input is available in chat, image, audio, and video generation. A customizable hold-to-talk shortcut defaults to Space while a short tap in the composer still inserts a normal space.
- Settings and the speech configuration dialog close only from their top-right close button, preventing accidental dismissal through a backdrop or Escape.
- Shortcut guidance now lives under Shortcuts, while Help keeps concise topics and adds live search.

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

The output is written to `dist/`. Open http://127.0.0.1:3000. `server.js` serves the built files, proxies `/api/*` to `api.deepseek.com`, and saves the API key in `.data/settings.json`. If no saved key exists, `DEEPSEEK_API_KEY` is used as a fallback environment variable.

## Windows desktop app

Prebuilt Windows x64 installers are available from [GitHub Releases](https://github.com/Lonlytree-Graydog/ChatDeepSeek/releases). The current release includes the installer and its SHA-256 in the release notes.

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

Desktop builds are written to `release-electron/`. The portable executable is `ChatDeepSeek-0.9.8-x64.exe` and the Windows installer is `ChatDeepSeek-Setup-0.9.8-x64.exe`. Electron starts the included backend on a stable loopback origin, loads the built frontend from that backend, and stores API keys in the Electron user-data directory instead of the browser. The app and EXE use DeepSeek's official 512×512 icon from `fe-static.deepseek.com`.

Published versions are immutable. Use GitHub Releases for the current stable download; each release keeps its own tagged source and Windows binaries.

On Windows, all desktop versions use `%APPDATA%\\ChatDeepSeek` as the shared default data location. Chats, attachments, generated media, local settings, and API keys live below that directory. Settings → Data & storage shows the exact path and allows selecting another directory. After choosing an empty directory, “Migrate & restart” copies the current data before Chromium reopens the database and restarts the app automatically. An existing ChatDeepSeek data directory is reused directly, and the original directory is kept as a safe fallback. The desktop build also preserves the existing browser origin on first upgrade, so IndexedDB data remains readable.

## ComfyUI test provider

> [!WARNING]
> ComfyUI support is experimental and currently limited to text-to-image. Compatibility can vary between ComfyUI versions.

In Settings → Models & chat → ComfyUI compatibility layer, save a trusted local ComfyUI URL and import an API-format workflow. Then select ComfyUI and a workflow in image mode; output size and batch behavior are controlled by that workflow. Do not expose ComfyUI to the public internet without your own authentication and network protection.

## Features

- Multiple conversations with automatic titles, renaming, and deletion; edit prompts, regenerate replies, and switch between message branches. Conversation menus include Rename, Pin/Unpin, Multi-select, and Delete. Multi-select supports bulk pin, unpin, select-all, and permanent deletion. The sidebar collapses with a transition, and `Ctrl+K` searches titles, message content, and attachment names.
- Streaming replies, deep thinking, smart search, link reading, and source citations; stop generation or continue eligible replies.
- Enable an optional 10–20 character AI greeting for the four daily periods around 08:00, 12:00, 18:00, and 22:00. The current period is cached, can be regenerated from Settings, and clearly notes that API requests may incur charges.
- Configure a global text-chat prompt in a dedicated editor. It is appended to later text requests and included in context-usage estimates without affecting media generation or AI greetings.
- Edit or directly delete the saved DeepSeek API Key under Models & chat. Deleting it immediately returns to an empty key field without removing conversations, media-provider credentials, or other settings.
- Upload, paste, or drag and drop attachments; use voice input and read replies aloud. A live audio spectrum appears in the first row of the input area while recording on mobile.
- Manually select an image, audio, or video provider and model from the composer harness. Media providers use OpenAI-compatible Images, Audio Speech, or asynchronous Videos APIs. Generation appears inline in the conversation, while successful results are also saved automatically to the local media library.
- Use the experimental ComfyUI text-to-image provider after configuring it under Models & chat; see [ComfyUI test provider](#comfyui-test-provider).
- Zhipu/BigModel CogVideoX providers automatically use their native `/videos/generations` and `/async-result/{id}` task flow.
- MiniMax-H3 video providers use the v2 content payload, path-based `query/video_generation` polling, and the returned CDN URL. Other MiniMax providers retain their existing native video flow.
- MiniMax `speech-*` audio models use the native `/v1/t2a_v2` speech flow; other audio providers retain the OpenAI-compatible `/audio/speech` flow.
- Click generated images in the conversation or media library to open a full-screen preview.
- Full-screen image previews support edge-revealed previous/next controls, arrow-key switching, wheel zoom, drag-to-pan, zoom reset, and left/right 90-degree rotation. Mermaid previews retain their existing zoom and pan controls.
- Generate up to four independent images or videos at once. Successful results are shown individually in the conversation and saved independently to the media library; partial failures do not discard successful results.
- Choose an image or video resolution preset, or enter a custom width × height, directly from the composer. Video providers also define a default duration and MP4/WebM preference.
- Media mode, provider, model, voice, count, and resolution are remembered independently for each chat and restored after switching or restarting.
- Collapse the media control bar when more vertical writing space is needed; the compact toolbar keeps the media toggle at left and an icon-only media-library button beside Send.
- A live context ring sits between the media-library and Send buttons and tracks the next DeepSeek request as the draft or reply changes. The default compact style is a 24px hollow ring without a number; Appearance can switch to the 34px percentage ring. Click it to open the Context dashboard.
- The Context dashboard uses provider prompt usage as the total, marks message categories as local estimates, and explains common differences with cache-read and `Tools/server` figures.
- At 80% context pressure, earlier DeepSeek turns are compacted before the next request. Recent turns remain verbatim, earlier turns become a structured checkpoint, and a local extractive summary is used if the DeepSeek summary call fails.
- The media library separates Video, Image, and Audio into top tabs, shows the newest result first on each page, and uses a permanently visible scrollbar. Compact mode shows media only; full mode shows complete prompt/provider/model labels.
- Markdown, syntax highlighting, KaTeX math, and Mermaid diagrams, including bold text that follows Chinese text with an opening quote or bracket.
- Generated HTML blocks include a sandboxed preview mode, and a collapsible right-side rail shows user questions with click-to-jump navigation.
- Simplified Chinese and English, light and dark themes, mobile layouts, location settings, and chat history import and export.
- Settings are grouped into appearance, models and chat, shortcuts, context, data and storage, help, and about. The configurable `Ctrl+Alt` shortcut cycles input modes. Media provider APIs live under Models & chat; the Context dashboard shows window occupancy, composition, recent requests, and compaction status; media library display preferences live under Appearance.
- A Help section summarizes quick start, API configuration, personalization, file/media features, keyboard shortcuts, and data storage.
- Image size, audio format, video duration/format, and default voice are provider settings. GLM-compatible hosts default to `wav` and `female`; other OpenAI-compatible hosts default to `mp3` and `alloy`.
- Audio providers can define a list of available voices. The composer harness lets users switch the voice for each generation, while the selected voice is recorded with the saved result.

## File preview

Click a sent attachment to open a read-only preview beside the conversation. The preview reads the original file already stored on this device; it does not upload the file again or change its contents.

- **PDF and Office:** PDF, DOC/DOCX, XLS/XLSX, and PPT/PPTX are supported up to 32 MB. Office files are rendered by open-source browser engines and may show font substitutions or layout differences for complex documents. Password-protected, damaged, or unsupported layouts fail inside the preview pane without interrupting the chat.
- **Text and code:** Common plain-text and source-code files open as text for UTF-8, UTF-16, and GB18030 input up to 2 MB. HTML is shown as source and is not executed.
- **Images:** Uploaded images keep the existing full-screen viewer with zoom, pan, and rotation.
- **Replies as files:** Replies stay folded in file form from generation start. Thinking can remain visible or be collapsed by default with its title still expandable. Completed cards open as previews, downloads use the card name, and HTML previews open in the same pane and preserve Markdown scroll position when returning.
- **Model naming:** Default names come from the heading or opening sentence. Model-generated reply titles request an extra DeepSeek title only for newly completed replies, may incur extra usage, and fall back to the local name on failure.

The preview scope intentionally excludes SVG rendering, editable Office documents, Office macro formats, RTF/OpenDocument, ebooks, archives, and other specialist formats. An imported attachment without a locally stored original can show its file details but cannot be previewed.

## Security and stability

The desktop window uses context isolation and renderer sandboxing with Node disabled. Permissions are limited to local audio and fullscreen, and external navigation is passed to the system browser only for HTTP/HTTPS URLs. Attachment previews use local originals, and HTML previews run in a sandbox without app-origin access. Static pages and assets set headers against MIME sniffing, referrer leakage, and framing; hashed assets stay immutable-cached, while unversioned file-preview Workers and runtimes revalidate on every load.

Rendering libraries shipped into the app (KaTeX, Mermaid, DOMPurify, and lodash-es) have been updated to fixed versions. Automated dependency audit still reports `tar`, `glob`, and `minimatch` advisories through the build-only `electron-builder` toolchain. Those tools are not installed with the app, and the required fixes cross major versions, so they are tracked rather than force-overridden until compatible builder releases are available.

## Data and storage

The API key is stored only by the local backend in `.data/settings.json` or supplied through `DEEPSEEK_API_KEY`; it is not written to browser storage. Other settings are stored in localStorage. Conversations and original attachments are stored in IndexedDB. Local data is isolated by browser profile and site origin. Sending messages, uploading attachments, and using speech features sends the relevant content through the local backend to DeepSeek.

The saved DeepSeek API Key can be edited or deleted from Models & chat. Deleting it removes only the stored key from the local backend and does not remove conversations, media-provider credentials, or other settings; a `DEEPSEEK_API_KEY` environment fallback is not modified.

The experimental ComfyUI URL and imported API workflows are stored separately in the data directory's `comfyui.json`, isolated from the existing media provider configuration. Text-to-image jobs are submitted to the configured ComfyUI service by the local backend.

History import and export in Settings use ZIP archives. After confirmation and successful validation, importing replaces all local conversations and attachments. Exports include conversations and locally available original images, but exclude API keys, settings, and original non-image attachments. See the [history import/export documentation (Chinese)](src/services/chat/history/README.md) for the archive format and preservation details.

Settings → Data → Delete all chats clears all local conversations, original attachments, and unsent drafts after confirmation. It stops ongoing replies and returns to a new chat. Your API key and settings are preserved; files already uploaded to the API service are not deleted.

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

Chat uses `deepseek-flash` by default through Anthropic-compatible Messages / Files APIs. Speech features use ASR / TTS endpoints. Requests include extensions for search, link reading, titles, and `latest_reminder`, so the configured service must support the corresponding capabilities. Supported attachment formats are determined by server-side validation.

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
