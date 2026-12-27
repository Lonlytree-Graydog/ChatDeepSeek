# Changelog

## Unreleased

- No unreleased changes.

## 1.9.17 - 2026-12-27

- Search results now stay in one vertical list: image entries pair the usual source text with a compact thumbnail on the right whose frame follows the image's intrinsic aspect ratio and gives portrait images slightly more height, and citation hover highlighting and smooth scrolling also apply to results without images.

## 1.9.16 - 2026-12-27

- Image-search results can now be browsed as a compact thumbnail grid in the existing search-results panel, with source links, automatic load fallback, and linked citation hover highlights that smoothly reveal off-screen results.

## 1.9.15 - 2026-12-26

- Fixed intermittent blank HTML previews by completing optional formula preparation before the preview iframe opens.

## 1.9.14 - 2026-12-26

- Fixed bracketed TeX display formulas (`\[…\]`) so they render as equations in replies and HTML previews instead of appearing as literal source.

## 0.9.13 - 2026-12-25

- DeepSeek conversations can now switch between Flash and V4 Pro. Flash remains the default and supports images; V4 Pro is available for more complex work, with its higher cost and missing image-input support explained in the app and images blocked consistently.
- DeepSeek settings now show the current account balance, available status, granted and topped-up balances, and a manual refresh action. Balance data stays in memory and the API Key remains in the local backend.
- Transient notifications now stay centered over the active chat and model workspace when the sidebar, search panel, or a split preview changes the available width.
- Fixed ordinary DeepSeek V4 Pro messages being rejected by Flash-only server tools, inline titles, and `latest_reminder` context snapshots. Pro requests now omit those fields, the composer explains why search is unavailable for that model, and Help derives its limitation list from the same model-capability configuration.
- Switching from Flash to DeepSeek V4 Pro now shows a confirmation with the higher-cost warning and current capability limitations. Users can suppress future confirmations and turn them back on under DeepSeek text chat settings.

## 0.9.12 - 2026-12-21

- Added Strata as an independent local text-chat engine. Its settings discover model context windows and image support from Strata, accept an optional server API Key without exposing it to the interface, and keep its connection, models, and chat history separate from LM Studio.

## 0.9.11 - 2026-12-18

- Greetings are now shared across DeepSeek and every configured LM Studio model within the same time period, language, and location. Switching models no longer regenerates an existing greeting, and legacy local-model cache entries remain reusable.
- Reorganized the Help documentation for models into separate, searchable sections for text-model selection, LM Studio local models, and speech/media providers.
- Redesigned the configured LM Studio summary as a scrollable model list that shows every model name, context window, and image/text capability independently.
- Widened the LM Studio connection and model configuration dialog so model settings and image-input guidance no longer overlap.
- LM Studio settings now support up to 32 configured models, each with its own context window and image capability. Loading the model list automatically adds every discovered model; the composer menu switches directly between DeepSeek and each local model while preserving the selected model for new chats.
- Added a live status dot beside the LM Studio settings title: green when the configured service is reachable and red when it is disconnected.
- Fixed startup opening the Settings dialog when no DeepSeek API Key was configured, even though a local LM Studio text model was ready to use.
- DeepSeek's DeepThink and smart-search controls now use compact icon-only buttons at every viewport width while retaining their tooltips and accessible labels.
- AI greetings now support both text-chat providers: the selected DeepSeek provider uses API-backed flash, while LM Studio uses the selected local model without requiring a DeepSeek API Key. The setting now lives under Shared chat behavior, and local greetings are cached separately by model.

## 0.9.10 - 2026-12-18

- Added a manual text-chat connection to a local LM Studio OpenAI-compatible server, with configurable model and context window, streaming final text and optional model-emitted reasoning, and no automatic provider fallback. The currently selected provider and model are remembered across new conversations and app restarts.
- Added opt-in PNG/JPEG input for LM Studio vision models. Images stay local, use per-image and per-request limits, can include a bounded recent-image history, and never use DeepSeek Files API or attachment IDs.
- Added automatic titles for untitled LM Studio conversations and generalized model-generated Markdown reply titles so each title uses the provider that produced its answer. LM Studio combines both title requests when needed and disables reasoning for the short title request to support single-concurrency servers.
- Reorganized model settings into independently collapsible DeepSeek, LM Studio, and shared conversation sections. LM Studio setup uses a dedicated configuration dialog, and unsupported DeepSeek-only controls are hidden instead of shown as disabled.

## 0.9.9 - 2026-12-17

- Fixed hold-to-talk shortcut customization to accept single-key bindings, constrained recorder feedback to the settings column, removed per-row reset buttons, and removed blue outlines from selected model categories and the microphone test card.

## 0.9.8 - 2026-12-17

- Added an optional CapsWriter local speech-recognition compatibility layer under Models & chat. Settings can connect to a loopback CapsWriter service and test it with the microphone, and voice input is now available in chat plus image, audio, and video generation without requiring a DeepSeek API Key for local recognition.
- Added a customizable hold-to-talk shortcut in Settings, defaulting to Space. In the chat composer a tap still inserts a space while a long press records until release.
- Reorganized Models & chat into sticky Chat & model, Speech recognition, and Media generation areas, with model connection and conversation behavior separated to reduce scrolling.
- Moved speech provider choices into a dedicated settings dialog and added an OpenAI-compatible cloud speech API option with configurable URL, model, and API Key.
- Changed Settings and its speech configuration dialog to close only from the top-right close button, preventing accidental dismissal through a backdrop, Escape, or a secondary cancel action.
- Moved the keyboard shortcut reference from Help into Shortcuts, refreshed Help for the current model, speech recognition, media, and data settings, and added live help search.

## 0.9.7 - 2026-12-15

- Clarified Help and both READMEs for always-collapsed reply files, model-generated titles, same-name Markdown downloads, and in-pane HTML previews.
- Added an off-by-default Collapse thinking by default switch above Show replies as files; it hides collapsible reasoning by default while keeping the title available for expansion.
- Fixed sticky code-block headers overlapping content in Markdown reply previews by moving the side-pane inset inside the rendered Markdown.
- Updated runtime rendering dependencies to fixed versions, added static security headers, and changed unversioned file-preview assets to revalidate instead of using immutable caching.

## 0.9.6 - 2026-12-15

- Added an opt-in model-generated title request for newly completed Markdown reply files, with bounded content, local caching, cancellation, and fallback to the local name.
- Kept Markdown replies in file form throughout generation instead of expanding the response and collapsing it at completion; reasoning remains visible and completed cards become previewable.
- Used the displayed reply file name for Markdown downloads in file mode while keeping timestamped names for normal replies.
- Fixed HTML previews inside Markdown reply files closing both panes; previews now switch within the file pane with a back action, preserve scroll position, and return to Markdown before Escape closes the file pane.

## 0.9.5 - 2026-12-15

- Fixed the question navigator remaining open over file previews; it now collapses for every right-side preview just as it does for HTML previews.
- Added an off-by-default Show replies as files option under Appearance & language. Completed assistant replies can appear as Markdown file cards named from their heading, opening sentence, or conversation title, and open as rendered previews in the right pane.

## 0.9.3 - 2026-12-15

- Added a read-only file preview pane for PDF, DOC/DOCX, XLS/XLSX, and PPT/PPTX attachments, plus UTF-8, UTF-16, and GB18030 text and source-code files. Previews run locally, keep image lightboxes unchanged, explain failures, and have separate Help sections for file viewing and media generation.

## 0.9.2 - 2026-12-11

- Added a concise ComfyUI test-provider setup and safety guide to both READMEs.
- Added an optional 10–20 character AI greeting that follows four daily time periods, caches one phrase per period, crossfades when it changes, and can be regenerated manually in Settings.
- Added a global text-chat prompt with a dedicated editor, applying it to later requests and context-usage estimates.
- Expanded in-app Help with the behavior and cost details of AI greetings and the global prompt.
- Added an explicit delete action for the locally stored DeepSeek API Key.

## 0.9.1 - 2026-12-10

- Added edge-revealed previous and next controls to media image previews, with arrow-key navigation and a position counter.
- Added a Shortcuts settings section where the input-mode cycle shortcut can be recorded and persisted; the default is Ctrl+Alt.
- Fixed temporary data-directory overrides being written into the saved app data location.

## 0.9.0 - 2026-12-10

- Added an isolated ComfyUI compatibility layer as an experimental feature, with configurable local URL and API-format workflow import. ComfyUI appears as a fixed image provider and currently supports text-to-image only.
- Fixed successful ComfyUI submissions being shown as rejected when ComfyUI returned an empty `node_errors` object.
- Added a live ComfyUI connection indicator based on `/system_stats` and stable saved/connection feedback in Settings.
- Hid image size and generation count controls for ComfyUI so output dimensions and batch behavior follow the imported workflow.
- Changed the ComfyUI address field to a saved read-only row with an explicit edit action.
- Expanded the in-app Help page with ComfyUI address, connection status, workflow import, and text-to-image behavior.

## 0.8.12 - 2026-12-07

- Added Video, Image, and Audio tabs to the media library, with item counts and newest-first ordering on each page, and moved the total count beside the Media Library title.
- Changed the composer media-library entry to an icon-only control while keeping its tooltip and accessible name.
- Refreshed the English and Chinese README titles, project positioning, quick-start links, and current release download guidance.
- Added a Markdown download action to assistant replies.
- Added repository-wide Git workflow, version consistency checks, and release standards.

## 0.8.11 - 2026-11-24

- Fixed bold Markdown that begins immediately after Chinese text and an opening quote or bracket, without changing escaped delimiters or inline code.
- Added left and right 90-degree rotation actions to image previews while preserving zoom, pan, and zoom reset. Mermaid previews keep their existing controls.

## 0.8.10 - 2026-11-22

- Aligned the Context composition total with provider-reported prompt usage while keeping category values explicitly marked as estimates.
- Added a compact cache-read indicator and a `Tools/server` estimate bucket so provider-added context is no longer hidden by the local breakdown.

## 0.8.9 - 2026-11-22

- Added an Appearance setting for the composer context ring. The default compact mode uses a thicker 24px hollow ring without a number; the detailed mode keeps the 34px percentage ring.
- Kept the larger Context dashboard ring unchanged and always numeric.

## 0.8.8 - 2026-11-22

- Added a live context-usage ring beside Send that tracks the next DeepSeek request and updates while editing or streaming.
- Added automatic context compaction at 80% pressure: recent turns stay verbatim, earlier turns become a reusable checkpoint, and a local extractive summary takes over if the DeepSeek summary call fails.
- Added a Context settings dashboard with window occupancy, available space, composition, recent-request history, and compaction status.

## 0.8.7 - 2026-11-20

- Compressed full-row audio cards in the media library from 136px to 66px while keeping the native audio controls at their full working height.
- Moved audio download and delete actions beside the player instead of below it, preventing overlap on desktop and mobile layouts.

## 0.8.6 - 2026-11-20

- Fixed conversation menus jumping to the upper-left corner when the pointer moves onto the adjacent sidebar scrollbar.
- Made changing the desktop data directory a one-click migration that copies user data and restarts the app before Chromium reopens the database.
- Skip browser caches and Chromium lock files during migration while retaining the original data directory as a safe fallback.

## 0.8.5 - 2026-11-19

- Fixed squeezed native audio controls by giving media-library audio cards a full grid row and a stable player width.
- Added a stable minimum width to generated audio players and freed extra width on narrow screens.

## 0.8.4 - 2026-11-19

- Fixed Mermaid full-screen previews opening at their tiny intrinsic SVG size instead of filling the viewport.
- Allow image and Mermaid preview panning at every zoom level so any content position can be moved to the center.
- Archived the Windows x64 build as the third stable release.

## 0.8.3 - 2026-11-19

- Added a full-screen Mermaid diagram preview action beside the code block copy button.
- Added cursor-centered wheel zoom, drag-to-pan, and zoom reset to image and Mermaid full-screen previews.

## 0.8.2 - 2026-11-19

- Disable HTML preview and download until the current response finishes generating.
- Hide the question navigator while the HTML split preview is open.

## 0.8.1 - 2026-11-19

- Moved HTML download into the sticky code block toolbar.
- Added a draggable divider for resizing the chat and HTML preview panes.

## 0.8.0 - 2026-11-19

- Moved HTML preview into a persistent split pane with an HTML download action.
- Kept the preview pane and search sources mutually exclusive and aligned the question navigator to the chat pane.
- Made code block headers sticky and refined question navigator pointer and scrollbar spacing.

## 0.7.9 - 2026-11-19

- Moved HTML preview into a right-side drawer and made code block headers sticky while scrolling.
- Preserved sandboxed HTML execution, code copy actions, and the question navigator behavior.

## 0.7.8 - 2026-11-19

- Moved the question navigator left to keep it clear of the message scrollbar when expanded.
- Collapse the question navigator after a pointer click and mouse leave instead of keeping it expanded through button focus.

## 0.7.7 - 2026-11-18

- Added sandboxed HTML preview with a code/preview switch for generated HTML blocks.
- Added a collapsible right-side question navigator that expands on hover and jumps between user messages.

## 0.7.6 - 2026-11-18

- Open pasted or attached images in the composer as a full-screen preview before sending.

## 0.7.5 - 2026-11-18

- Added the native MiniMax speech adapter using `/v1/t2a_v2` and hex audio decoding.
- Kept other audio providers on the existing OpenAI-compatible `/audio/speech` flow.

## 0.7.4 - 2026-11-18

- Require the header close button to dismiss the media provider add/edit dialog; backdrop clicks and Escape no longer close it.

## 0.7.3 - 2026-11-18

- Fixed MiniMax-H3 video generation to use the v2 content payload, path-based task polling, and returned CDN URL.
- Kept legacy MiniMax, Zhipu, and generic video provider request flows isolated from the H3 adapter.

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
