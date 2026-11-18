# Changelog

## 0.7.2 - 2026-11-18

- Remember media mode, provider, model, voice, count, and image/video resolution per chat.
- Restore each chat's previous media controls after switching conversations or restarting.
- Let new chats inherit the latest controls from the new-chat draft.

## 0.7.1 - 2026-11-18

- Added native MiniMax video generation using `video_generation`, `query/video_generation`, and `files/retrieve`.
- Mapped composer resolutions to MiniMax `768P`/`1080P` and normalized duration values.

## 0.7.0 - 2026-11-18

- Added chat multi-select with bulk pin, unpin, select-all, and permanent delete.
- Added per-chat Rename, Pin/Unpin, Multi-select, and Delete actions to the conversation menu.
- Added persistent pinned-chat grouping above date-based history groups.
- Fixed native video fullscreen requests in Electron for the local app origin.
- Released stale media-library object URLs when the library closes.
- Kept the multi-select control in the history header so the application name remains fully visible.

## 0.6.3 - 2026-11-18

- Fixed Zhipu CogVideoX video generation to use `/videos/generations` and `/async-result/{id}`.
- Added automatic Zhipu/BigModel video adapter selection while preserving the OpenAI-compatible Videos flow.

## 0.6.2 - 2026-11-18

- Added a collapsible media control bar with a compact composer layout.
- Moved the media-type toggle to the left and the media-library button beside Send when collapsed.

## 0.6.1 - 2026-11-18

- Added a custom width × height option to image and video resolution controls.
- Kept the media-library label on one line and allowed the composer controls to reflow when space is limited.

## 0.6.0 - 2026-11-18

- Added OpenAI-compatible asynchronous video generation with polling and direct-response fallbacks.
- Added MP4/WebM provider preferences, video duration, and per-generation image/video resolution controls.
- Added independent generation of 1–4 images or videos using single-output prompt planning.
- Added inline video playback, downloads, media-library storage, and video provider settings.

## 0.5.4 - 2026-11-18

- Split multi-image requests into independent single-image prompts before generation.
- Added a no-collage output constraint with a fallback when prompt planning is unavailable.
- Added independent scrolling to the media provider configuration dialog while keeping its actions visible.

## 0.5.3 - 2026-11-18

- Separated text chat and media generation into distinct groups within Models & chat.
- Displayed the fixed text provider as DeepSeek and corrected the media provider settings path.
- Fixed narrow-screen and localized settings rows so labels and selectors reflow cleanly.

## 0.5.2 - 2026-11-18

- Added a dedicated Help section covering quick start, API settings, file/media workflows, shortcuts, and data storage.

## 0.5.1 - 2026-11-18

- Moved media provider API configuration into Models & chat.
- Moved media library label preferences into Appearance.
- Changed compact media library mode to show media only, with no text labels.
- Made the media library scrollbar permanently visible and kept cards at content height.

## 0.5.0 - 2026-11-18

- Added image count selection from 1 to 4 in the composer harness.
- Added two-request concurrency with partial-success reporting.
- Added multi-image conversation layouts with per-image download and lightbox preview.
- Saved every successful image independently to the local media library.
- Added a stable scrollbar and non-shrinking media cards to the media library.
- Added compact/full media label settings for prompts, providers, and models.

## 0.4.0 - 2026-11-18

- Added provider-defined available voice lists and per-generation voice selection in the composer harness.
- Added default voice selection inside each media provider configuration.
- Recorded the selected voice in conversation media and the local media library.
- Preserved compatibility with providers that expose only one voice.

## 0.3.1 - 2026-11-18

- Added provider-specific image size, audio format, and default voice settings.
- Added automatic GLM defaults (`wav` and `female`) while preserving OpenAI-compatible defaults.
- Removed the unnecessary image `n` request field.
- Added detailed media generation errors with provider, model, HTTP status, and upstream message.
- Corrected downloaded file extensions for WebP, GIF, WAV, PCM, and OGG.

## 0.3.0 - 2026-11-18

- Moved image and audio generation into the active conversation flow.
- Added inline generation status, generated media messages, and image lightbox preview.
- Retained the local media library for automatic saved results, playback, download, and deletion.
- Kept generated media available across application restarts through the unified data directory.

## 0.2.0 - 2026-11-18

- Added manual image and audio generation with OpenAI-compatible media providers.
- Added a provider/model harness below the chat composer.
- Added media provider management under Settings → Media generation.
- Added a persistent local media library with preview, download, and deletion.
- Added a fixed desktop browser origin and migration from previous random ports so IndexedDB data remains accessible.
- Added backend integration tests for provider configuration and image/audio generation.

## 0.1.3 - 2026-11-18

- First stable desktop baseline.
- Added the Electron desktop application and unified local data directory.
- Added configurable data storage, sidebar animation, conversation search, four-section settings, and the About page.
