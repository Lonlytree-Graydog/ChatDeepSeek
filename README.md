# chat-demo

English | [简体中文](README.zh-CN.md)

A chat demo powered by the DeepSeek API with a small built-in Node backend. The browser only talks to the local backend, which stores the API key and proxies DeepSeek requests.

You can [try the original online demo](https://deepseek-ai.github.io/chat-demo/). The local version in this repository requires the included backend because API keys are no longer stored in the browser.

## Getting started

Install Node.js 22.12+ and pnpm, then run:

```sh
git clone https://github.com/deepseek-ai/chat-demo.git
cd chat-demo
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

## Electron desktop app

Run the desktop app from source:

```sh
pnpm desktop
```

Create an unpacked Windows build or a portable EXE:

```sh
pnpm desktop:pack
pnpm desktop:dist
```

Desktop builds are written to `release-electron/`. The portable executable is `ChatDeepSeek-0.7.2-x64.exe`. Electron starts the included backend on a stable loopback origin, loads the built frontend from that backend, and stores API keys in the Electron user-data directory instead of the browser. The app and EXE use DeepSeek's official 512×512 icon from `fe-static.deepseek.com`.

Immutable release archives live under `release-stable/`. The second stable release is `0.7.0-second-stable`.

On Windows, all desktop versions use `%APPDATA%\\ChatDeepSeek` as the shared default data location. Chats, attachments, generated media, local settings, and API keys live below that directory. Settings → Data & storage shows the exact path and allows selecting another directory; on the next launch, an empty destination receives a copy of the current data while an existing ChatDeepSeek data directory is reused directly. The desktop build also preserves the existing browser origin on first upgrade, so IndexedDB data remains readable.

## Features

- Multiple conversations with automatic titles, renaming, and deletion; edit prompts, regenerate replies, and switch between message branches. Conversation menus include Rename, Pin/Unpin, Multi-select, and Delete. Multi-select supports bulk pin, unpin, select-all, and permanent deletion. The sidebar collapses with a transition, and `Ctrl+K` searches titles, message content, and attachment names.
- Streaming replies, deep thinking, smart search, link reading, and source citations; stop generation or continue eligible replies.
- Upload, paste, or drag and drop attachments; use voice input and read replies aloud. A live audio spectrum appears in the first row of the input area while recording on mobile.
- Manually select an image, audio, or video provider and model from the composer harness. Media providers use OpenAI-compatible Images, Audio Speech, or asynchronous Videos APIs. Generation appears inline in the conversation, while successful results are also saved automatically to the local media library.
- Zhipu/BigModel CogVideoX providers automatically use their native `/videos/generations` and `/async-result/{id}` task flow.
- MiniMax video providers automatically use `video_generation`, `query/video_generation`, and `files/retrieve`.
- Click generated images in the conversation or media library to open a full-screen preview.
- Generate up to four independent images or videos at once. Successful results are shown individually in the conversation and saved independently to the media library; partial failures do not discard successful results.
- Choose an image or video resolution preset, or enter a custom width × height, directly from the composer. Video providers also define a default duration and MP4/WebM preference.
- Media mode, provider, model, voice, count, and resolution are remembered independently for each chat and restored after switching or restarting.
- Collapse the media control bar when more vertical writing space is needed; the compact toolbar keeps the media toggle at left and the media-library button beside Send.
- The media library uses a permanently visible scrollbar. Compact mode shows media only; full mode shows complete prompt/provider/model labels.
- Markdown, syntax highlighting, KaTeX math, and Mermaid diagrams.
- Simplified Chinese and English, light and dark themes, mobile layouts, location settings, and chat history import and export.
- Settings are grouped into appearance, models and chat, data and storage, help, and about. Media provider APIs live under Models & chat; media library display preferences live under Appearance.
- A Help section summarizes quick start, API configuration, file/media features, keyboard shortcuts, and data storage.
- Image size, audio format, video duration/format, and default voice are provider settings. GLM-compatible hosts default to `wav` and `female`; other OpenAI-compatible hosts default to `mp3` and `alloy`.
- Audio providers can define a list of available voices. The composer harness lets users switch the voice for each generation, while the selected voice is recorded with the saved result.

## Data and storage

The API key is stored only by the local backend in `.data/settings.json` or supplied through `DEEPSEEK_API_KEY`; it is not written to browser storage. Other settings are stored in localStorage. Conversations and original attachments are stored in IndexedDB. Local data is isolated by browser profile and site origin. Sending messages, uploading attachments, and using speech features sends the relevant content through the local backend to DeepSeek.

History import and export in Settings use ZIP archives. After confirmation and successful validation, importing replaces all local conversations and attachments. Exports include conversations and locally available original images, but exclude API keys, settings, and original non-image attachments. See the [history import/export documentation (Chinese)](src/services/chat/history/README.md) for the archive format and preservation details.

Settings → Data → Delete all chats clears all local conversations, original attachments, and unsent drafts after confirmation. It stops ongoing replies and returns to a new chat. Your API key and settings are preserved; files already uploaded to the API service are not deleted.

## Development

| Command       | Description                  |
| ------------- | ---------------------------- |
| `pnpm dev`       | Start the frontend development server |
| `pnpm dev:server` | Start the local API and backend       |
| `pnpm build`     | Build into `dist/`                    |
| `pnpm start`     | Serve the built app and API           |
| `pnpm desktop`   | Build and launch the Electron app     |
| `pnpm desktop:pack` | Build an unpacked Windows app      |
| `pnpm desktop:dist` | Build a portable Windows EXE       |
| `pnpm test`      | Run the backend integration tests     |
| `pnpm type`      | Run TypeScript type checks            |
| `pnpm lint`      | Lint with oxlint                      |
| `pnpm format`    | Format with oxfmt                     |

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
