import clsx from 'clsx'
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  IconAudioWaveOutline16,
  IconGalleryOutline16,
  IconGlobeLanguageOutline14,
  IconImageOutline16,
  IconPaperclipOutline16,
  IconSendOutline16,
  IconStopFill16,
  IconThinkOutline14,
  IconVideoOutline16,
} from '../base/icons.js'
import {
  setDeepSeekProSwitchNoticeEnabled,
  setSearch,
  setThinking,
  useSettings,
} from '../../services/settings.js'
import { useIsMobile } from '../../app/viewport.js'
import {
  sendMediaMessage,
  sendMessage,
  selectChatTarget,
  stopReply,
  useChatStore,
} from '../../services/chat/store.js'
import {
  addDraftFiles,
  EMPTY_DRAFT,
  getDraft,
  prepareDraftMessage,
  removeDraftAttachment,
  retryDraftAttachment,
  setDraftText,
  useDrafts,
} from '../../services/chat/drafts.js'
import { stopReadAloud } from '../../services/speech/readAloud.js'
import { useSpeechRecognitionConfig } from '../../services/api/speech.js'
import { IconButton } from '../base/IconButton.js'
import { Tooltip } from '../base/Tooltip.js'
import { ensureApiKey, openSettings } from '../settings/settingsDialogState.js'
import { DragMask, useFileDrop } from './DragMask.js'
import { DeepSeekProNotice } from './DeepSeekProNotice.js'
import { showToast } from '../base/toastState.js'
import {
  ACCEPT,
  LM_STUDIO_IMAGE_ACCEPT,
  isImage,
  resolveMimeType,
  useUploads,
  validateLocalChatImages,
} from '../../services/attachments.js'
import { DraftAttachments } from './DraftAttachments.js'
import { useVoiceInput } from './useVoiceInput.js'
import { useVoiceInputShortcut } from './useVoiceInputShortcut.js'
import { canStartVoiceInput } from './voiceInputPolicy.js'
import { VoiceButton } from './VoiceButton.js'
import { Spectrum } from './Spectrum.js'
import { useTranslate } from '../../i18n/index.js'
import { MediaHarness } from '../media/MediaHarness.js'
import {
  bindMediaSession,
  openMediaLibrary,
  toggleMediaControls,
  useMediaComposer,
} from '../media/mediaState.js'
import { useMediaProviders } from '../../services/api/media.js'
import { COMFYUI_PROVIDER_ID, useComfyUI } from '../../services/api/comfyui.js'
import { getLmStudioModelProfile, useLmStudioConfig } from '../../services/api/lmStudio.js'
import { getStrataModelProfile, useStrataConfig } from '../../services/api/strata.js'
import { getVisibleMessages } from '../../services/chat/branches.js'
import {
  formatTokenCount,
  formatUsagePercent,
  getContextUsage,
} from '../../services/chat/context.js'
import {
  composeChatSystemPrompt,
  composeLocalChatSystemPrompt,
} from '../../services/chat/systemPrompt.js'
import {
  DEEPSEEK_CHAT_MODELS,
  getChatTargetSupportsImages,
  DEFAULT_DEEPSEEK_TARGET,
  getDeepSeekModelProfile,
  isLocalChatTarget,
  isChatTarget,
  requiresDeepSeekProSwitchNotice,
  type ChatTarget,
} from '../../services/chat/targets.js'
import { ContextUsageRing } from '../context/ContextUsageRing.js'
import { Select } from '../base/Select.js'
import styles from './ChatInput.module.css'

/** 输入框：自适应高度的文本框 + 文件 + 深度思考与智能搜索开关 + 语音输入 + 发送 / 停止 */
export const ChatInput = memo(function ChatInput({ sessionId }: { sessionId: string | null }) {
  const [boundSessionId, setBoundSessionId] = useState<string | null | undefined>(undefined)

  useLayoutEffect(() => {
    bindMediaSession(sessionId)
    setBoundSessionId(sessionId)
  }, [sessionId])

  // 切换目标时释放录音、转写和 DOM 状态；文字与附件由草稿服务保留。
  if (boundSessionId === undefined || boundSessionId !== sessionId) {
    return null
  }
  return <Input key={sessionId === null ? 'new' : `session:${sessionId}`} sessionId={sessionId} />
})

const Input = ({ sessionId }: { sessionId: string | null }) => {
  const t = useTranslate()
  const [pendingDeepSeekProTarget, setPendingDeepSeekProTarget] = useState<ChatTarget | null>(null)
  const draft = useDrafts((state) => state.drafts.get(sessionId) ?? EMPTY_DRAFT)
  const { text, attachments } = draft
  const imageAttachments = attachments.filter((attachment) => attachment.isImage)
  const setText = (value: string) => setDraftText(sessionId, value)
  const draftReady = useUploads((state) => prepareDraftMessage(draft, state.tasks) !== null)
  const streaming = useChatStore(
    (state) => sessionId !== null && Object.hasOwn(state.streaming, sessionId)
  )
  const thinking = useSettings((state) => state.thinking)
  const deepSeekProSwitchNoticeEnabled = useSettings(
    (state) => state.deepSeekProSwitchNoticeEnabled
  )
  const apiKeyConfigured = useSettings((state) => state.apiKeyConfigured)
  const contextRingShowsValue = useSettings((state) => state.contextRingShowsValue)
  const importingHistory = useChatStore((state) => state.importingHistory)
  const isMobile = useIsMobile()
  const search = useSettings((state) => state.search)
  const globalChatPrompt = useSettings((state) => state.globalChatPrompt)
  const mediaMode = useMediaComposer((state) => state.mode)
  const mediaProviderId = useMediaComposer((state) => state.providerId)
  const mediaModel = useMediaComposer((state) => state.model)
  const mediaVoice = useMediaComposer((state) => state.voice)
  const mediaCount = useMediaComposer((state) => state.mediaCount)
  const mediaImageSize = useMediaComposer((state) => state.imageSize)
  const mediaVideoSize = useMediaComposer((state) => state.videoSize)
  const mediaControlsCollapsed = useMediaComposer((state) => state.controlsCollapsed)
  const speechProvider = useSpeechRecognitionConfig((state) => state.config.provider)
  const openAICompatibleApiKeyConfigured = useSpeechRecognitionConfig(
    (state) => state.config.openAICompatibleApiKeyConfigured
  )
  const providers = useMediaProviders((state) => state.providers)
  const comfyWorkflows = useComfyUI((state) => state.workflows)
  const session = useChatStore((state) =>
    sessionId !== null && Object.hasOwn(state.sessionCache, sessionId)
      ? state.sessionCache[sessionId]
      : undefined
  )
  const compacting = useChatStore((state) =>
    sessionId === null ? false : state.compacting[sessionId] === true
  )
  const newChatTarget = useChatStore((state) => state.newChatTarget)
  const lmStudioConfig = useLmStudioConfig((state) => state.config)
  const strataConfig = useStrataConfig((state) => state.config)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const history = useMemo(() => (session ? getVisibleMessages(session) : []), [session])
  const chatTarget: ChatTarget =
    session && isChatTarget(session.chatTarget)
      ? session.chatTarget
      : session
        ? DEFAULT_DEEPSEEK_TARGET
        : newChatTarget
  const isLocal = isLocalChatTarget(chatTarget)
  const localProfile =
    chatTarget.provider === 'lmStudio'
      ? getLmStudioModelProfile(lmStudioConfig, chatTarget.model)
      : chatTarget.provider === 'strata'
        ? getStrataModelProfile(strataConfig, chatTarget.model)
        : undefined
  const localSupportsImages = Boolean(localProfile?.supportsImages)
  const targetSupportsImages = getChatTargetSupportsImages(chatTarget)
  const targetSupportsServerTools =
    chatTarget.provider === 'deepseek' &&
    Boolean(getDeepSeekModelProfile(chatTarget.model)?.capabilities.serverTools)
  const modelChoices: { value: string; label: string; target: ChatTarget }[] = [
    ...DEEPSEEK_CHAT_MODELS.map((profile) => ({
      value: `deepseek:${profile.model}`,
      label: t(profile.labelKey),
      target: {
        provider: 'deepseek' as const,
        model: profile.model,
      },
    })),
    ...lmStudioConfig.models.map((profile) => ({
      value: `lmStudio:${profile.model}`,
      label: `LM Studio · ${profile.model}`,
      target: {
        provider: 'lmStudio' as const,
        model: profile.model,
        contextWindow: profile.contextWindow,
        supportsImages: profile.supportsImages,
      },
    })),
    ...strataConfig.models.map((profile) => ({
      value: `strata:${profile.model}`,
      label: `Strata · ${profile.model}`,
      target: {
        provider: 'strata' as const,
        model: profile.model,
        contextWindow: profile.contextWindow,
        supportsImages: profile.supportsImages,
      },
    })),
  ]
  if (!isLocal && lmStudioConfig.models.length === 0) {
    modelChoices.push({
      value: 'lmStudio:configure',
      label: `LM Studio · ${t('chatModelLocal')}`,
      target: {
        provider: 'lmStudio',
        model: '',
        contextWindow: lmStudioConfig.contextWindow,
        supportsImages: false,
      },
    })
  }
  if (!isLocal && strataConfig.models.length === 0) {
    modelChoices.push({
      value: 'strata:configure',
      label: `Strata · ${t('chatModelLocal')}`,
      target: {
        provider: 'strata',
        model: '',
        contextWindow: strataConfig.contextWindow,
        supportsImages: false,
      },
    })
  }
  if (
    isLocal &&
    !modelChoices.some((choice) => choice.value === `${chatTarget.provider}:${chatTarget.model}`)
  ) {
    modelChoices.push({
      value: `${chatTarget.provider}:${chatTarget.model}`,
      label: `${chatTarget.provider === 'strata' ? 'Strata' : 'LM Studio'} · ${chatTarget.model}`,
      target: chatTarget,
    })
  }
  const modelChoiceValue = `${chatTarget.provider}:${chatTarget.model}`
  const systemPrompt = useMemo(
    () =>
      isLocal
        ? composeLocalChatSystemPrompt(globalChatPrompt)
        : composeChatSystemPrompt(globalChatPrompt),
    [globalChatPrompt, isLocal]
  )
  const draftFiles = useMemo(
    () =>
      draft.attachments.map(({ id, file, isImage }) => ({
        id,
        serverId: null,
        name: file.name,
        size: file.size,
        isImage,
        mimeType: file.type,
      })),
    [draft.attachments]
  )
  const contextUsage = useMemo(
    () =>
      getContextUsage({
        session,
        history,
        draftText: text,
        draftFiles,
        systemPrompt,
        contextWindow: isLocalChatTarget(chatTarget) ? chatTarget.contextWindow : undefined,
        target: chatTarget,
      }),
    [chatTarget, draftFiles, history, session, systemPrompt, text]
  )

  useEffect(() => {
    if (!isLocalChatTarget(chatTarget) || streaming) {
      return
    }
    const selectedProfile =
      chatTarget.provider === 'strata'
        ? getStrataModelProfile(strataConfig, chatTarget.model)
        : getLmStudioModelProfile(lmStudioConfig, chatTarget.model)
    const fallbackProfile =
      sessionId === null
        ? chatTarget.provider === 'strata'
          ? (getStrataModelProfile(strataConfig, strataConfig.model) ?? strataConfig.models[0])
          : (getLmStudioModelProfile(lmStudioConfig, lmStudioConfig.model) ??
            lmStudioConfig.models[0])
        : undefined
    const profile = selectedProfile ?? fallbackProfile
    if (
      profile &&
      (chatTarget.model !== profile.model ||
        chatTarget.contextWindow !== profile.contextWindow ||
        Boolean(chatTarget.supportsImages) !== profile.supportsImages)
    ) {
      selectChatTarget(sessionId, {
        provider: chatTarget.provider,
        model: profile.model,
        contextWindow: profile.contextWindow,
        supportsImages: profile.supportsImages,
      })
    }
  }, [chatTarget, lmStudioConfig, sessionId, strataConfig, streaming])

  const applyChatTarget = (target: ChatTarget) => {
    if (!selectChatTarget(sessionId, target)) {
      return
    }
    const historyHasImages = history.some(
      (message) => message.role === 'user' && message.files.some((file) => file.isImage)
    )
    if (
      historyHasImages &&
      target.provider === 'deepseek' &&
      !getChatTargetSupportsImages(target)
    ) {
      showToast({ key: 'chatModelHistoryImagesUnsupported' })
    }
  }

  const changeChatTarget = (value: string) => {
    if (value === 'lmStudio:configure' || value === 'strata:configure') {
      showToast({
        key: value === 'strata:configure' ? 'strataNotConfigured' : 'lmStudioNotConfigured',
        type: 'error',
      })
      openSettings('chat', 'conversation')
      return
    }
    const choice = modelChoices.find((item) => item.value === value)
    if (!choice || streaming || importingHistory) {
      return
    }
    const configured =
      choice.target.provider === 'lmStudio'
        ? Boolean(getLmStudioModelProfile(lmStudioConfig, choice.target.model))
        : choice.target.provider === 'strata'
          ? Boolean(getStrataModelProfile(strataConfig, choice.target.model))
          : true
    if (!configured) {
      showToast({
        key:
          choice.target.provider === 'strata'
            ? 'strataModelNotConfigured'
            : 'lmStudioModelNotConfigured',
        type: 'error',
      })
      openSettings('chat', 'conversation')
      return
    }
    if (imageAttachments.length > 0 && !getChatTargetSupportsImages(choice.target)) {
      showToast({
        key:
          choice.target.provider === 'deepseek'
            ? 'chatModelImagesUnsupported'
            : choice.target.provider === 'strata'
              ? 'strataImagesUnsupported'
              : 'lmStudioImagesUnsupported',
        type: 'error',
      })
      return
    }
    if (
      (choice.target.provider === 'lmStudio' || choice.target.provider === 'strata') &&
      attachments.length > 0
    ) {
      const error = validateLocalChatImages(
        attachments.map((attachment) => attachment.file),
        0,
        0,
        choice.target.provider
      )
      if (error) {
        showToast({ ...error, type: 'error' })
        return
      }
    }
    if (
      requiresDeepSeekProSwitchNotice(chatTarget, choice.target, deepSeekProSwitchNoticeEnabled) &&
      pendingDeepSeekProTarget === null
    ) {
      setPendingDeepSeekProTarget(choice.target)
      return
    }
    applyChatTarget(choice.target)
  }

  const confirmDeepSeekProSwitch = (dontRemind: boolean) => {
    const target = pendingDeepSeekProTarget
    setPendingDeepSeekProTarget(null)
    if (!target) {
      return
    }
    if (dontRemind) {
      setDeepSeekProSwitchNoticeEnabled(false)
    }
    applyChatTarget(target)
  }

  const acceptFiles = (files: File[]) => {
    if (mediaMode !== 'chat') {
      showToast({ key: 'mediaAttachmentsUnsupported' })
      return
    }
    if (isLocal && !targetSupportsImages) {
      showToast({
        key:
          chatTarget.provider === 'strata'
            ? 'strataImagesUnsupported'
            : 'lmStudioImagesUnsupported',
        type: 'error',
      })
      return
    }
    if (
      chatTarget.provider === 'deepseek' &&
      !targetSupportsImages &&
      files.some((file) => isImage(resolveMimeType(file)))
    ) {
      showToast({ key: 'chatModelImagesUnsupported', type: 'error' })
      return
    }
    if (files.length === 0 || useChatStore.getState().importingHistory) {
      return
    }
    if (!isLocal && !ensureApiKey()) {
      return
    }
    const error = addDraftFiles(
      sessionId,
      files,
      chatTarget.provider === 'strata'
        ? 'strata'
        : chatTarget.provider === 'lmStudio'
          ? 'lmStudio'
          : 'deepseek'
    )
    if (error) {
      showToast(error)
    }
  }
  const retryFile = useCallback(
    (id: string) => {
      if (!useChatStore.getState().importingHistory && !isLocal && ensureApiKey()) {
        retryDraftAttachment(sessionId, id)
      }
    },
    [isLocal, sessionId]
  )
  const removeFile = useCallback(
    (id: string) => {
      if (!useChatStore.getState().importingHistory) {
        removeDraftAttachment(sessionId, id)
      }
    },
    [sessionId]
  )
  const dragging = useFileDrop(acceptFiles)

  /** 把快捷键产生的空格或转写结果插入光标处，并把光标移到内容之后 */
  const insertTextAtCursor = useCallback(
    (inserted: string) => {
      const textarea = textareaRef.current
      const current = getDraft(sessionId).text
      const start = textarea?.selectionStart ?? current.length
      const end = textarea?.selectionEnd ?? current.length
      setDraftText(sessionId, current.slice(0, start) + inserted + current.slice(end))
      requestAnimationFrame(() => {
        textarea?.focus({ preventScroll: true })
        textarea?.setSelectionRange(start + inserted.length, start + inserted.length)
      })
    },
    [sessionId]
  )

  const voice = useVoiceInput(insertTextAtCursor)

  useVoiceInputShortcut({
    cancel: voice.cancel,
    getChatTextarea: () => textareaRef.current,
    insertSpace: () => insertTextAtCursor(' '),
    start: () => {
      if (voice.status !== 'idle' || !voice.available) {
        return false
      }
      if (
        !canStartVoiceInput({
          provider: speechProvider,
          apiKeyConfigured,
          openAICompatibleApiKeyConfigured,
          importingHistory,
        })
      ) {
        if (speechProvider === 'deepseek' && !apiKeyConfigured && !importingHistory) {
          ensureApiKey()
        } else if (
          speechProvider === 'openAICompatible' &&
          !openAICompatibleApiKeyConfigured &&
          !importingHistory
        ) {
          openSettings('chat', 'speech')
        }
        return false
      }
      void voice.start()
      return true
    },
    stop: () => void voice.stop(),
  })

  // 欢迎页导入后会话 ID 不变，不能依赖卸载取消语音；订阅开始事件也覆盖快速完成的导入。
  const cancelVoice = voice.cancel
  useEffect(
    () =>
      useChatStore.subscribe((state, previous) => {
        if (state.importingHistory && !previous.importingHistory) {
          cancelVoice()
        }
      }),
    [cancelVoice]
  )

  // 移动端录音时用频谱替代输入框内容
  const recording = voice.status === 'recording'

  // 排队、上传中或上传失败的附件都留在输入框，全部上传成功后才能发送
  const selectedMediaProviderReady =
    mediaMode === 'image' && mediaProviderId === COMFYUI_PROVIDER_ID
      ? comfyWorkflows.some((workflow) => workflow.id === mediaModel)
      : providers.some(
          (provider) =>
            provider.id === mediaProviderId &&
            provider.kind === mediaMode &&
            provider.models.includes(mediaModel)
        )
  const canSend =
    mediaMode === 'chat'
      ? !importingHistory &&
        !streaming &&
        voice.status === 'idle' &&
        draftReady &&
        (!isLocal || Boolean(localProfile)) &&
        (imageAttachments.length === 0 || targetSupportsImages)
      : !importingHistory &&
        !streaming &&
        voice.status === 'idle' &&
        Boolean(text.trim()) &&
        attachments.length === 0 &&
        selectedMediaProviderReady

  const send = () => {
    if (mediaMode !== 'chat') {
      const prompt = getDraft(sessionId).text.trim()
      if (mediaProviderId === COMFYUI_PROVIDER_ID && mediaMode === 'image') {
        const workflow = comfyWorkflows.find((item) => item.id === mediaModel)
        if (!prompt) {
          return
        }
        if (!workflow) {
          showToast({ key: 'mediaNoWorkflow', type: 'error' })
          return
        }
        if (
          !sendMediaMessage(sessionId, {
            kind: 'image',
            providerId: COMFYUI_PROVIDER_ID,
            model: workflow.id,
            count: 1,
            prompt,
          })
        ) {
          showToast({ key: 'mediaGenerationFailed', type: 'error' })
          return
        }
        stopReadAloud()
        return
      }
      const provider = providers.find(
        (item) =>
          item.id === mediaProviderId && item.kind === mediaMode && item.models.includes(mediaModel)
      )
      if (!prompt) {
        return
      }
      if (getDraft(sessionId).attachments.length > 0) {
        showToast({ key: 'mediaAttachmentsUnsupported' })
        return
      }
      if (!provider) {
        showToast({ key: 'mediaNoProviders', type: 'error' })
        return
      }
      if (
        !sendMediaMessage(sessionId, {
          kind: mediaMode,
          providerId: provider.id,
          model: mediaModel,
          voice: mediaVoice,
          count: mediaCount,
          size:
            mediaMode === 'image'
              ? mediaImageSize
              : mediaMode === 'video'
                ? mediaVideoSize
                : undefined,
          prompt,
        })
      ) {
        showToast({ key: 'mediaGenerationFailed', type: 'error' })
        return
      }
      stopReadAloud()
      return
    }
    if (
      useChatStore.getState().importingHistory ||
      voice.status !== 'idle' ||
      !prepareDraftMessage(getDraft(sessionId), useUploads.getState().tasks)
    ) {
      return
    }
    // 文本与上传完成态由提交动作读取最新快照，不使用上一次渲染的草稿。
    if (isLocal && (!localProfile || (attachments.length > 0 && !localSupportsImages))) {
      showToast({
        key: !localProfile
          ? chatTarget.provider === 'strata'
            ? 'strataModelNotConfigured'
            : 'lmStudioModelNotConfigured'
          : chatTarget.provider === 'strata'
            ? 'strataImagesUnsupported'
            : 'lmStudioImagesUnsupported',
        type: 'error',
      })
      return
    }
    if ((!isLocal && !ensureApiKey()) || !sendMessage(sessionId)) {
      return
    }
    stopReadAloud()
    if (isMobile) {
      textareaRef.current?.blur()
    } else {
      textareaRef.current?.focus()
    }
  }

  return (
    <div
      className={clsx(styles.wrapper, sessionId === null ? styles.home : styles.session)}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          textareaRef.current?.focus({ preventScroll: true })
        }
      }}
    >
      <DraftAttachments items={attachments} onRetry={retryFile} onRemove={removeFile} />
      <div className={styles.textareaWrapper}>
        <textarea
          ref={textareaRef}
          className={clsx(styles.textarea, recording && isMobile && styles.textareaHidden)}
          placeholder={
            mediaMode === 'image'
              ? t(mediaProviderId === COMFYUI_PROVIDER_ID ? 'mediaComfyUIHint' : 'mediaImageHint')
              : mediaMode === 'video'
                ? t('mediaVideoHint')
                : mediaMode === 'audio'
                  ? t('mediaAudioHint')
                  : t('chatInputPlaceholderChat')
          }
          rows={2}
          // 移动端不自动聚焦，避免一打开就弹出键盘
          autoFocus={!isMobile}
          disabled={importingHistory}
          value={text}
          onChange={(event) => setText(event.target.value)}
          onMouseDown={(event) => {
            // 首次点击时手动聚焦，避免 Safari 把整个页面滚到输入框位置。
            if (isMobile && event.button === 0 && document.activeElement !== event.currentTarget) {
              event.preventDefault()
              event.currentTarget.focus({ preventScroll: true })
            }
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault()
              send()
            }
          }}
          onPaste={(event) => {
            const files = Array.from(event.clipboardData.files)
            if (files.length > 0) {
              event.preventDefault()
              acceptFiles(files)
            }
          }}
        />
        {recording && isMobile ? <Spectrum getAnalyser={voice.getAnalyser} /> : null}
        <div className={styles.mirror} aria-hidden>
          {`${text}\n`}
        </div>
      </div>
      <div className={styles.functionRow}>
        <div className={styles.leftControls}>
          {mediaControlsCollapsed ? (
            <Tooltip content={t('mediaControlsExpand')}>
              <button
                type="button"
                className={styles.compactModeButton}
                aria-label={t('mediaControlsExpand')}
                aria-expanded="false"
                onClick={toggleMediaControls}
              >
                {mediaMode === 'image' ? (
                  <IconImageOutline16 />
                ) : mediaMode === 'video' ? (
                  <IconVideoOutline16 />
                ) : mediaMode === 'audio' ? (
                  <IconAudioWaveOutline16 />
                ) : (
                  <IconThinkOutline14 />
                )}
              </button>
            </Tooltip>
          ) : null}
          {mediaMode === 'chat' ? (
            <>
              <Select
                className={styles.modelSelect}
                ariaLabel={t('chatModelSelector')}
                value={modelChoiceValue}
                disabled={streaming || importingHistory}
                options={modelChoices.map(({ value, label }) => ({ value, label }))}
                onChange={changeChatTarget}
              />
              {!isLocal ? (
                <div className={styles.toggles}>
                  <Tooltip content={t('deactivatedThinkTooltip')}>
                    <button
                      type="button"
                      className={clsx(styles.toggle, thinking && styles.selected)}
                      aria-label={t('thinkingSwitch')}
                      aria-pressed={thinking}
                      onClick={() => setThinking(!thinking)}
                    >
                      <IconThinkOutline14 />
                    </button>
                  </Tooltip>
                  <Tooltip
                    content={t(
                      targetSupportsServerTools
                        ? 'deactivatedSearchTooltip'
                        : 'chatModelServerToolsUnsupported'
                    )}
                  >
                    <button
                      type="button"
                      className={clsx(
                        styles.toggle,
                        targetSupportsServerTools && search && styles.selected
                      )}
                      aria-label={t('search')}
                      aria-pressed={targetSupportsServerTools && search}
                      disabled={!targetSupportsServerTools}
                      onClick={() => {
                        if (targetSupportsServerTools) {
                          setSearch(!search)
                        }
                      }}
                    >
                      <IconGlobeLanguageOutline14 />
                    </button>
                  </Tooltip>
                </div>
              ) : null}
            </>
          ) : null}
        </div>
        <div className={styles.right}>
          <VoiceButton
            status={voice.status}
            disabled={!voice.available}
            seconds={voice.seconds}
            onClick={() => {
              if (voice.status !== 'idle') {
                void voice.toggle()
              } else if (
                canStartVoiceInput({
                  provider: speechProvider,
                  apiKeyConfigured,
                  openAICompatibleApiKeyConfigured,
                  importingHistory,
                })
              ) {
                void voice.toggle()
              } else if (!importingHistory) {
                if (speechProvider === 'deepseek') {
                  ensureApiKey()
                } else if (speechProvider === 'openAICompatible') {
                  openSettings('chat', 'speech')
                }
              }
            }}
          />
          {mediaMode === 'chat' ? (
            <>
              <IconButton
                size="m"
                tone="primary"
                icon={<IconPaperclipOutline16 />}
                tooltip={t(
                  isLocal && !targetSupportsImages
                    ? chatTarget.provider === 'strata'
                      ? 'strataImagesUnsupported'
                      : 'lmStudioImagesUnsupported'
                    : 'uploadFile'
                )}
                disabled={importingHistory || (isLocal && !targetSupportsImages)}
                onClick={() => {
                  if (isLocal || ensureApiKey()) {
                    fileInputRef.current?.click()
                  }
                }}
              />
              <input
                ref={fileInputRef}
                type="file"
                multiple
                hidden
                accept={isLocal ? LM_STUDIO_IMAGE_ACCEPT : ACCEPT}
                onChange={(event) => {
                  acceptFiles(Array.from(event.target.files ?? []))
                  event.target.value = ''
                }}
              />
            </>
          ) : null}
          {mediaControlsCollapsed ? (
            <IconButton
              size="m"
              icon={<IconGalleryOutline16 />}
              tooltip={t('mediaOpenLibrary')}
              onClick={openMediaLibrary}
            />
          ) : null}
          {mediaMode === 'chat' ? (
            <Tooltip
              content={
                compacting
                  ? t('contextUsageCompacting', {
                      percent: formatUsagePercent(contextUsage.ratio),
                    })
                  : t('contextUsageTooltip', {
                      percent: formatUsagePercent(contextUsage.ratio),
                      used: formatTokenCount(contextUsage.promptTokens),
                      total: formatTokenCount(contextUsage.contextWindow),
                    })
              }
            >
              <button
                type="button"
                className={styles.contextButton}
                aria-label={t('contextUsageTitle')}
                onClick={() => openSettings('context')}
              >
                <ContextUsageRing
                  ratio={contextUsage.ratio}
                  compacting={compacting}
                  showValue={contextRingShowsValue}
                  ariaLabel={t('contextUsageTitle')}
                />
              </button>
            </Tooltip>
          ) : null}
          {streaming && sessionId ? (
            <button
              type="button"
              className={styles.sendButton}
              aria-label={t('chatInputStopButtonTooltip')}
              onClick={() => {
                stopReadAloud()
                stopReply(sessionId)
              }}
            >
              <IconStopFill16 />
            </button>
          ) : (
            <button
              type="button"
              className={clsx(styles.sendButton, !canSend && styles.disabled)}
              aria-label={t('send')}
              aria-disabled={!canSend}
              onClick={send}
            >
              <IconSendOutline16 />
            </button>
          )}
        </div>
      </div>
      <MediaHarness />
      {dragging ? <DragMask /> : null}
      {pendingDeepSeekProTarget ? (
        <DeepSeekProNotice
          onCancel={() => setPendingDeepSeekProTarget(null)}
          onConfirm={confirmDeepSeekProSwitch}
        />
      ) : null}
    </div>
  )
}
