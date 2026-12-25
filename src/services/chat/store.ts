import { create } from 'zustand'
import { createId } from '../../utils/id.js'
import { ApiError, streamMessage } from '../api/client.js'
import type { CreateMessageRequest } from '../api/types.js'
import {
  getLmStudioModelProfile,
  streamLmStudioChat,
  useLmStudioConfig,
  type LmStudioImageInput,
} from '../api/lmStudio.js'
import { getStrataModelProfile, streamStrataChat, useStrataConfig } from '../api/strata.js'
import { extractFileIds, getFileErrorCode, isRetryableApiError } from '../api/errors.js'
import {
  generateMedia,
  planImagePrompts,
  planVideoPrompts,
  useMediaProviders,
  type MediaKind,
} from '../api/media.js'
import { COMFYUI_PROVIDER_ID, generateComfyUIImage, useComfyUI } from '../api/comfyui.js'
import {
  cancelUpload,
  describeUploadError,
  isLmStudioImage,
  MAX_LM_STUDIO_IMAGES,
  MAX_LM_STUDIO_IMAGE_MB,
  MAX_LM_STUDIO_IMAGES_TOTAL_MB,
  uploadAttachment,
  useUploads,
} from '../attachments.js'
import { rememberGeneratedReplyFileTitle, useReplyFileTitles } from '../replyFileTitle.js'
import { replyFileTitleCacheKey } from '../replyFileTitleCore.js'
import { useSettings } from '../settings.js'
import { appendBranch, getVisibleMessages, normalizeSession, selectVersion } from './branches.js'
import * as db from './db.js'
import {
  clearAllDrafts,
  clearDraft,
  clearSentDraft,
  getDraft,
  prepareDraftMessage,
} from './drafts.js'
import { createLatestReminder } from './latestReminder.js'
import {
  applyEvent,
  canContinueReply,
  getCompactionBoundary,
  getContextRounds,
  getReplyText,
  settleReply,
  toRequestMessages,
} from './reply.js'
import {
  AUTO_COMPACT_THRESHOLD,
  buildLocalCompactionSummary,
  createCompaction,
  getContextUsage,
  planContextCompaction,
} from './context.js'
import { summarizeContextPlan } from './compact.js'
import { toLmStudioRequestMessages } from './lmStudio.js'
import {
  generateLmStudioConversationTitle,
  generateLmStudioReplyFileTitle,
  generateLmStudioTitles,
} from './lmStudioTitle.js'
import { composeChatSystemPrompt, composeLocalChatSystemPrompt } from './systemPrompt.js'
import {
  DEFAULT_DEEPSEEK_TARGET,
  decodeStoredChatTarget,
  encodeChatTarget,
  getChatTargetSupportsImages,
  getReplyTarget,
  isLocalChatTarget,
  isChatTarget,
  sameChatTarget,
  type ChatTarget,
  type LocalChatTarget,
} from './targets.js'
import { buildReplyView } from './view.js'
import {
  toSessionSummary,
  type AssistantMessage,
  type ContextCompaction,
  type FileAttachment,
  type Message,
  type Session,
  type SessionSummary,
  type UserMessage,
} from './types.js'

/** 保留最近打开的详情；当前会话、生成中及尚未成功保存的会话不淘汰。 */
const SESSION_CACHE_LIMIT = 5
/** 安全审核固定开启，所有请求都走扩展模式 */
const SAFETY_CHECK = { level: 'high' } as const
/** 服务端判定 file_id 失效后，重新补传并重发的最多次数（不含首次请求） */
const FILE_RETRY_LIMIT = 2
/** 退避基数，第 n 次重试等待 2^n 倍；连续失败达到上限就放弃，把原始报错展示出来 */
const FILE_RETRY_BASE_DELAY = 1000
const CHAT_TARGET_PREFERENCE_KEY = 'chat-demo:chat-target'

const readChatTargetPreference = () => {
  if (typeof localStorage === 'undefined') {
    return { ...DEFAULT_DEEPSEEK_TARGET }
  }
  try {
    return decodeStoredChatTarget(localStorage.getItem(CHAT_TARGET_PREFERENCE_KEY))
  } catch {
    return { ...DEFAULT_DEEPSEEK_TARGET }
  }
}

const rememberChatTarget = (target: ChatTarget) => {
  if (typeof localStorage === 'undefined') {
    return
  }
  try {
    localStorage.setItem(CHAT_TARGET_PREFERENCE_KEY, encodeChatTarget(target))
  } catch {
    // 浏览器存储不可用时仍保留本次页面生命周期的选择。
  }
}

/** 阅读链接始终开启，智能搜索开关控制是否另行声明搜索工具（含边想边搜）。 */
const serverTools = (search: boolean): CreateMessageRequest['tools'] => {
  const tools: CreateMessageRequest['tools'] = [
    { type: 'deepseek_read_url', name: 'deepseek_read_url' },
  ]
  if (search) {
    tools.push({ type: 'deepseek_web_search', name: 'deepseek_web_search' })
  }
  return tools
}

/** 允许自动补标题的请求；手动重命名后取消本轮标题写入，包含主动清空标题的情况。 */
const titleRequests = new Set<AbortController>()
/** LM Studio 标题是回答后的独立请求；同一会话只保留最新一次，手动改名时取消。 */
const lmStudioTitleTasks = new Map<string, AbortController>()

type ChatState = {
  ready: boolean
  initError: boolean
  /** 历史导入或全部删除期间锁定交互，提交成功前仍展示原有记录。 */
  importingHistory: boolean
  /** 仅列表元数据，按 updatedAt 降序；流式消息更新不会改变此数组。 */
  sessions: SessionSummary[]
  sessionCache: Record<string, Session>
  sessionLoadErrors: Record<string, boolean>
  sessionSaveErrors: Record<string, boolean>
  /** null 表示新对话（欢迎页） */
  activeId: string | null
  /** 新对话尚未创建会话时使用的手动选择。 */
  newChatTarget: ChatTarget
  /** 正在生成回复的会话 */
  streaming: Record<string, AbortController>
  /** 正在为下一次请求生成上下文检查点的会话 */
  compacting: Record<string, boolean>
}

export const useChatStore = create<ChatState>(() => ({
  ready: false,
  initError: false,
  importingHistory: false,
  sessions: [],
  sessionCache: {},
  sessionLoadErrors: {},
  sessionSaveErrors: {},
  activeId: null,
  newChatTarget: readChatTargetPreference(),
  streaming: {},
  compacting: {},
}))

const { getState: get, setState: set } = useChatStore

const sortSessions = (sessions: SessionSummary[]) =>
  [...sessions].sort(
    (a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || b.updatedAt - a.updatedAt
  )

const getSession = (id: string) => {
  const cache = get().sessionCache
  return Object.hasOwn(cache, id) ? cache[id] : undefined
}

const getStreamController = (id: string) => {
  const streams = get().streaming
  return Object.hasOwn(streams, id) ? streams[id] : undefined
}

const setCompacting = (id: string, compacting: boolean) =>
  set((state) => ({
    compacting: {
      ...state.compacting,
      [id]: compacting,
    },
  }))

const sameSummary = (a: SessionSummary, b: SessionSummary) =>
  a.title === b.title &&
  a.createdAt === b.createdAt &&
  a.updatedAt === b.updatedAt &&
  Boolean(a.pinned) === Boolean(b.pinned)

const sessionAccess = new Map<string, number>()
const unsavedSessions = new Set<string>()
/** 保存失败时保留原件，重试成功后才释放。 */
const pendingFiles = new Map<string, db.StoredFile[]>()
const deletingSessions = new Set<string>()
const deletionTasks = new Set<Promise<boolean>>()
const streamFlushes = new Map<string, () => void>()
let accessSequence = 0
let historyEpoch = 0
let initTask: Promise<void> | undefined
const sessionLoads = new Map<string, { promise: Promise<void> }>()

const touchSession = (id: string) => sessionAccess.set(id, ++accessSequence)

const trimSessionCache = () => {
  const state = get()
  const ids = Object.keys(state.sessionCache)
  if (ids.length <= SESSION_CACHE_LIMIT) {
    return
  }
  const removable = ids
    .filter(
      (id) =>
        id !== state.activeId &&
        !Object.hasOwn(state.streaming, id) &&
        !unsavedSessions.has(id) &&
        !deletingSessions.has(id)
    )
    .sort((a, b) => (sessionAccess.get(a) ?? 0) - (sessionAccess.get(b) ?? 0))
  const evicted = new Set(removable.slice(0, ids.length - SESSION_CACHE_LIMIT))
  for (const id of evicted) {
    sessionAccess.delete(id)
  }
  if (evicted.size > 0) {
    set({
      sessionCache: Object.fromEntries(
        Object.entries(state.sessionCache).filter(([id]) => !evicted.has(id))
      ),
    })
  }
}

const updateSession = (id: string, update: (session: Session) => Session) =>
  set((state) => {
    const previous = Object.hasOwn(state.sessionCache, id) ? state.sessionCache[id] : undefined
    if (!previous) {
      return state
    }
    const session = update(previous)
    if (session === previous) {
      return state
    }
    return {
      sessionCache: { ...state.sessionCache, [id]: session },
      sessions: sameSummary(previous, session)
        ? state.sessions
        : sortSessions(
            state.sessions.map((summary) =>
              summary.id === id ? toSessionSummary(session) : summary
            )
          ),
    }
  })

const updateReply = (sessionId: string, reply: AssistantMessage) =>
  updateSession(sessionId, (session) => ({
    ...session,
    messages: session.messages.map((message) =>
      message.id === reply.id
        ? { ...reply, parentId: message.parentId, selectedChildId: message.selectedChildId }
        : message
    ),
  }))

const persist = (sessionId: string) => {
  const session = getSession(sessionId)
  if (session) {
    unsavedSessions.add(sessionId)
    if (deletingSessions.has(sessionId)) {
      return
    }
    const epoch = historyEpoch
    const files = pendingFiles.get(sessionId)
    void db
      .saveSession(session, files)
      .then(() => {
        if (epoch !== historyEpoch || !getSession(sessionId)) {
          return
        }
        if (pendingFiles.get(sessionId) === files) {
          pendingFiles.delete(sessionId)
        }
        if (getSession(sessionId) === session) {
          unsavedSessions.delete(sessionId)
          set((state) => ({
            sessionSaveErrors: Object.fromEntries(
              Object.entries(state.sessionSaveErrors).filter(([id]) => id !== sessionId)
            ),
          }))
          trimSessionCache()
        }
      })
      .catch((error: unknown) => {
        db.reportStorageError('save session')(error)
        if (epoch === historyEpoch && getSession(sessionId)) {
          set((state) => ({
            sessionSaveErrors: { ...state.sessionSaveErrors, [sessionId]: true },
          }))
        }
      })
  }
}

export const retrySaveSessions = () => {
  if (!get().importingHistory) {
    unsavedSessions.forEach(persist)
  }
}

/** 离开前先合并尚未绘制的增量；隐藏期间浏览器可能暂停动画帧。 */
export const bindChatPersistence = () => {
  const save = () => {
    if (get().importingHistory) {
      return
    }
    for (const [id, flush] of streamFlushes) {
      flush()
      persist(id)
    }
    for (const id of unsavedSessions) {
      if (!streamFlushes.has(id)) {
        persist(id)
      }
    }
  }
  const onVisibilityChange = () => {
    if (document.visibilityState === 'hidden') {
      save()
    }
  }
  document.addEventListener('visibilitychange', onVisibilityChange)
  window.addEventListener('pagehide', save)
  return () => {
    document.removeEventListener('visibilitychange', onVisibilityChange)
    window.removeEventListener('pagehide', save)
  }
}

/** 按所选目标和当前开关创建回复；本机引擎首版不支持思考与搜索扩展。 */
const createReply = (target: ChatTarget): AssistantMessage => {
  const { thinking, search } = useSettings.getState()
  const isLocal = isLocalChatTarget(target)
  return {
    id: createId(),
    role: 'assistant',
    createdAt: Date.now(),
    model: target.model,
    target: { ...target },
    thinking: isLocal ? undefined : thinking,
    search: isLocal ? false : search,
    prefix: !isLocal,
    status: 'pending',
    blocks: [],
  }
}

const getSessionTarget = (session: Session): ChatTarget =>
  isChatTarget(session.chatTarget) ? session.chatTarget : DEFAULT_DEEPSEEK_TARGET

const isConfiguredChatTarget = (target: ChatTarget) =>
  target.provider === 'lmStudio'
    ? getLmStudioModelProfile(useLmStudioConfig.getState().config, target.model) !== undefined
    : target.provider === 'strata'
      ? getStrataModelProfile(useStrataConfig.getState().config, target.model) !== undefined
      : true

const rememberCurrentChatTarget = (target: ChatTarget) => {
  set({ newChatTarget: { ...target } })
  rememberChatTarget(target)
}

const appendLmStudioThinking = (
  reply: AssistantMessage,
  text: string,
  now: number
): AssistantMessage => {
  const blocks = [...reply.blocks]
  const last = blocks.at(-1)
  if (last?.type === 'thinking' && last.endedAt === undefined) {
    blocks[blocks.length - 1] = { ...last, thinking: last.thinking + text }
  } else {
    blocks.push({ type: 'thinking', thinking: text, startedAt: now })
  }
  return {
    ...reply,
    status: 'streaming',
    blocks,
  }
}

const appendLmStudioText = (
  reply: AssistantMessage,
  text: string,
  now: number
): AssistantMessage => {
  const blocks = [...reply.blocks]
  let last = blocks.at(-1)
  if (last?.type === 'thinking' && last.endedAt === undefined) {
    blocks[blocks.length - 1] = { ...last, endedAt: now }
    last = blocks.at(-1)
  }
  if (last?.type === 'text') {
    blocks[blocks.length - 1] = { ...last, text: last.text + text }
  } else {
    blocks.push({ type: 'text', text })
  }
  return {
    ...reply,
    status: 'streaming',
    blocks,
  }
}

const startLmStudioTitleTask = (
  sessionId: string,
  provider: 'lmStudio' | 'strata',
  model: string,
  history: Message[],
  question: UserMessage,
  reply: AssistantMessage
) => {
  const answer = getReplyText(reply).trim()
  const session = getSession(sessionId)
  if (!answer || !session) {
    return
  }
  const replyMarkdown = buildReplyView(reply, false).answer?.markdown ?? ''
  const settings = useSettings.getState()
  const needsConversationTitle = !session.title.trim()
  const replyFile = {
    conversationTitle: session.title,
    userPrompt: question.content,
    markdown: replyMarkdown,
  }
  const wantsReplyFileTitle =
    Boolean(replyMarkdown) && settings.replyAsMarkdownFile && settings.modelReplyFileName
  const cachedReplyKey =
    wantsReplyFileTitle && !needsConversationTitle
      ? replyFileTitleCacheKey({ messageId: reply.id, ...replyFile })
      : null
  const needsReplyFileTitle =
    wantsReplyFileTitle &&
    (!cachedReplyKey || !useReplyFileTitles.getState().entries[cachedReplyKey])
  if (!needsConversationTitle && !needsReplyFileTitle) {
    return
  }
  const turns = getContextRounds(history)
    .slice(-2)
    .map(([user, assistant]) => ({
      user: user.content,
      assistant: getReplyText(assistant),
    }))
  turns.push({ user: question.content, assistant: answer })

  lmStudioTitleTasks.get(sessionId)?.abort()
  const controller = new AbortController()
  lmStudioTitleTasks.set(sessionId, controller)
  const task =
    needsConversationTitle && needsReplyFileTitle
      ? generateLmStudioTitles({
          provider,
          model,
          turns,
          replyFile,
          signal: controller.signal,
        })
      : needsConversationTitle
        ? generateLmStudioConversationTitle({
            provider,
            model,
            turns,
            signal: controller.signal,
          }).then((conversationTitle) => ({
            conversationTitle,
            replyFileTitle: null,
          }))
        : generateLmStudioReplyFileTitle({
            provider,
            model,
            ...replyFile,
            signal: controller.signal,
          }).then((replyFileTitle) => ({
            conversationTitle: null,
            replyFileTitle,
          }))

  void task
    .then(({ conversationTitle, replyFileTitle }) => {
      if (controller.signal.aborted) {
        return
      }
      let changed = false
      if (conversationTitle) {
        updateSession(sessionId, (current) => {
          if (current.title.trim()) {
            return current
          }
          changed = true
          return { ...current, title: conversationTitle }
        })
      }
      if (changed) {
        persist(sessionId)
      }
      const currentSettings = useSettings.getState()
      const current = getSession(sessionId)
      if (
        replyFileTitle &&
        current &&
        currentSettings.replyAsMarkdownFile &&
        currentSettings.modelReplyFileName
      ) {
        const key = replyFileTitleCacheKey({
          messageId: reply.id,
          userPrompt: question.content,
          markdown: replyMarkdown,
          conversationTitle: current.title,
        })
        rememberGeneratedReplyFileTitle(key, replyFileTitle)
      }
    })
    .finally(() => {
      if (lmStudioTitleTasks.get(sessionId) === controller) {
        lmStudioTitleTasks.delete(sessionId)
      }
    })
}

const createMediaReply = (request: {
  kind: MediaKind
  providerId: string
  providerName: string
  model: string
  voice?: string
  count?: number
  prompt: string
}): AssistantMessage => ({
  id: createId(),
  role: 'assistant',
  createdAt: Date.now(),
  model: null,
  thinking: false,
  search: false,
  prefix: false,
  status: 'pending',
  blocks: [],
  media: {
    status: 'generating',
    kind: request.kind,
    providerId: request.providerId,
    providerName: request.providerName,
    model: request.model,
    voice: request.voice,
    requestedCount:
      request.kind === 'image' || request.kind === 'video'
        ? Math.min(4, Math.max(1, request.count ?? 1))
        : 1,
    prompt: request.prompt,
  },
})

/** 仍在生成中的回复（页面关闭或导出时未结束）按「已停止」处理 */
const settleInterrupted = (session: Session): Session => {
  if (
    !session.messages.some(
      (m) => m.role === 'assistant' && (m.status === 'pending' || m.status === 'streaming')
    )
  ) {
    return session
  }
  return {
    ...session,
    messages: session.messages.map((m) =>
      m.role === 'assistant' && (m.status === 'pending' || m.status === 'streaming')
        ? {
            ...settleReply(m, 'stopped', session.updatedAt),
            media: m.media?.status === 'generating' ? { ...m.media, status: 'stopped' } : m.media,
          }
        : m
    ),
  }
}

export const initChat = (): Promise<void> => {
  if (get().ready) {
    return Promise.resolve()
  }
  if (initTask) {
    return initTask
  }
  const epoch = historyEpoch
  set({ initError: false })
  initTask = (async () => {
    try {
      const summaries = await db.loadSessionSummaries()
      if (epoch === historyEpoch) {
        set({ ready: true, sessions: sortSessions(summaries) })
      }
    } catch (error) {
      if (epoch === historyEpoch) {
        set({ initError: true })
        db.reportStorageError('read local sessions')(error)
      }
    } finally {
      if (epoch === historyEpoch) {
        initTask = undefined
      }
    }
  })()
  return initTask
}

/** 同一会话合并并发读取；切换只改变 activeId，旧请求不会把界面切回去。 */
const ensureSessionLoaded = (id: string): Promise<void> => {
  const cached = getSession(id)
  if (cached) {
    if (get().activeId === id) {
      rememberCurrentChatTarget(getSessionTarget(cached))
    }
    return Promise.resolve()
  }
  const pending = sessionLoads.get(id)
  if (pending) {
    return pending.promise
  }
  const epoch = historyEpoch
  set((state) => ({ sessionLoadErrors: { ...state.sessionLoadErrors, [id]: false } }))
  const load = { promise: Promise.resolve() }
  sessionLoads.set(id, load)
  load.promise = (async () => {
    try {
      const stored = await db.loadSession(id)
      if (epoch !== historyEpoch || sessionLoads.get(id) !== load) {
        return
      }
      const summary = get().sessions.find((session) => session.id === id)
      if (!summary) {
        return
      }
      if (!stored) {
        throw new Error(`Session ${id} is missing from local storage`)
      }
      const settled = settleInterrupted(normalizeSession(stored))
      // 读取期间可能已在列表重命名，保留最新元数据，不能让旧读取覆盖它。
      const session = sameSummary(settled, summary) ? settled : { ...settled, ...summary }
      touchSession(id)
      set((state) => ({ sessionCache: { ...state.sessionCache, [id]: session } }))
      if (get().activeId === id) {
        rememberCurrentChatTarget(getSessionTarget(session))
      }
      if (session !== stored) {
        persist(id)
      }
      trimSessionCache()
    } catch (error) {
      if (epoch === historyEpoch && sessionLoads.get(id) === load) {
        set((state) => ({ sessionLoadErrors: { ...state.sessionLoadErrors, [id]: true } }))
        db.reportStorageError('read session')(error)
      }
    } finally {
      if (sessionLoads.get(id) === load) {
        sessionLoads.delete(id)
      }
    }
  })()
  return load.promise
}

/** 等所有回复的收尾（落盘）完成 */
const waitForIdle = (sessionId?: string) =>
  new Promise<void>((resolve) => {
    const isIdle = (state: ChatState) =>
      sessionId === undefined
        ? Object.keys(state.streaming).length === 0
        : !Object.hasOwn(state.streaming, sessionId)
    if (isIdle(get())) {
      resolve()
      return
    }
    const unsubscribe = useChatStore.subscribe((state) => {
      if (isIdle(state)) {
        unsubscribe()
        resolve()
      }
    })
  })

/**
 * 替换历史对话：先写入暂存，成功后原子替换旧记录；写入为空即删除全部会话与附件。
 * 期间停止生成并禁止修改会话；失败时清除暂存，保留原有记录。
 */
export const replaceHistory = async (write: () => Promise<void>): Promise<number> => {
  if (get().importingHistory) {
    throw new Error('History replacement is already in progress')
  }
  set({ importingHistory: true })
  try {
    for (const controller of Object.values(get().streaming)) {
      controller.abort()
    }
    for (const controller of lmStudioTitleTasks.values()) {
      controller.abort()
    }
    lmStudioTitleTasks.clear()
    // 已开始的单条删除先同步到内存，避免本次替换失败后列表残留已被删除的记录。
    await Promise.all(deletionTasks)
    historyEpoch += 1
    initTask = undefined
    sessionLoads.clear()
    await waitForIdle()
    await db.clearStaging()
    let summaries: SessionSummary[]
    try {
      await write()
      summaries = await db.commitStaging()
    } catch (error) {
      await db.clearStaging().catch(db.reportStorageError('clear unfinished history replacement'))
      throw error
    }
    sessionAccess.clear()
    unsavedSessions.clear()
    pendingFiles.clear()
    clearAllDrafts()
    set({
      ready: true,
      initError: false,
      sessions: sortSessions(summaries),
      sessionCache: {},
      sessionLoadErrors: {},
      sessionSaveErrors: {},
      activeId: null,
    })
    return summaries.length
  } finally {
    set({ importingHistory: false })
    retrySaveSessions()
    const { activeId, ready } = get()
    // 替换失败时恢复被取消的详情读取，原有记录继续可用。
    if (activeId !== null) {
      void ensureSessionLoaded(activeId)
    } else if (!ready) {
      void initChat()
    }
  }
}

export const newChat = () => {
  if (!get().importingHistory) {
    set({ activeId: null })
    trimSessionCache()
  }
}

/** 手动选择只影响下一轮；生成期间不能换模型，旧回答及分支保持不变。 */
export const selectChatTarget = (sessionId: string | null, target: ChatTarget): boolean => {
  if (
    get().importingHistory ||
    !isChatTarget(target) ||
    !isConfiguredChatTarget(target) ||
    (sessionId !== null && getStreamController(sessionId))
  ) {
    return false
  }
  if (sessionId === null) {
    rememberCurrentChatTarget(target)
    return true
  }
  const session = getSession(sessionId)
  if (!session) {
    return false
  }
  rememberCurrentChatTarget(target)
  if (sameChatTarget(getSessionTarget(session), target)) {
    return true
  }
  updateSession(sessionId, (current) => ({ ...current, chatTarget: { ...target } }))
  persist(sessionId)
  return true
}

export const selectSession = (id: string) => {
  if (!get().importingHistory && get().sessions.some((session) => session.id === id)) {
    touchSession(id)
    set({ activeId: id })
    void ensureSessionLoaded(id)
    trimSessionCache()
  }
}

export const renameSession = (id: string, title: string) => {
  if (get().importingHistory || deletingSessions.has(id)) {
    return
  }
  const controller = getStreamController(id)
  if (controller) {
    titleRequests.delete(controller)
  }
  const localTitle = lmStudioTitleTasks.get(id)
  if (localTitle) {
    localTitle.abort()
    lmStudioTitleTasks.delete(id)
  }
  if (getSession(id)) {
    updateSession(id, (session) => ({ ...session, title }))
    persist(id)
  } else {
    set((state) => ({
      sessions: state.sessions.map((session) =>
        session.id === id ? { ...session, title } : session
      ),
    }))
    void db.renameSession(id, title).catch(db.reportStorageError('rename session'))
  }
}

/**
 * 删除会话；本地原件仅在没有其他会话引用时清理。远端文件不删：导入、编辑、重新生成都会复用同一个附件，
 * 同一服务端文件可能被多个会话引用，不维护引用计数。
 */
export const removeSession = (id: string): Promise<boolean> => {
  const task = removeSessionData(id).finally(() => deletionTasks.delete(task))
  deletionTasks.add(task)
  return task
}

/** 按选择顺序逐个删除，返回未能删除的会话 ID。 */
export const removeSessions = async (ids: string[]): Promise<string[]> => {
  const failed: string[] = []
  for (const id of ids) {
    if (!(await removeSession(id))) {
      failed.push(id)
    }
  }
  return failed
}

/** 批量置顶或取消置顶，不改变会话最后更新时间。 */
export const setSessionsPinned = async (ids: string[], pinned: boolean): Promise<boolean> => {
  if (get().importingHistory || ids.length === 0) {
    return false
  }
  const selected = new Set(ids)
  try {
    await db.setSessionsPinned([...selected], pinned)
    set((state) => ({
      sessions: sortSessions(
        state.sessions.map((session) =>
          selected.has(session.id) ? { ...session, pinned: pinned || undefined } : session
        )
      ),
      sessionCache: Object.fromEntries(
        Object.entries(state.sessionCache).map(([id, session]) => [
          id,
          selected.has(id) ? { ...session, pinned: pinned || undefined } : session,
        ])
      ),
    }))
    return true
  } catch (error) {
    db.reportStorageError('pin sessions')(error)
    return false
  }
}

const removeSessionData = async (id: string): Promise<boolean> => {
  if (get().importingHistory || deletingSessions.has(id)) {
    return false
  }
  const epoch = historyEpoch
  deletingSessions.add(id)
  try {
    getStreamController(id)?.abort()
    lmStudioTitleTasks.get(id)?.abort()
    lmStudioTitleTasks.delete(id)
    // 等本会话的流收尾，避免删除之后又被收尾保存写回来。
    await waitForIdle(id)
    if (epoch !== historyEpoch) {
      return false
    }
    await db.deleteSession(id)
    if (epoch !== historyEpoch) {
      return true
    }
    sessionLoads.delete(id)
    sessionAccess.delete(id)
    unsavedSessions.delete(id)
    pendingFiles.delete(id)
    clearDraft(id)
    set((state) => ({
      sessions: state.sessions.filter((session) => session.id !== id),
      sessionCache: Object.fromEntries(
        Object.entries(state.sessionCache).filter(([key]) => key !== id)
      ),
      sessionLoadErrors: Object.fromEntries(
        Object.entries(state.sessionLoadErrors).filter(([key]) => key !== id)
      ),
      sessionSaveErrors: Object.fromEntries(
        Object.entries(state.sessionSaveErrors).filter(([key]) => key !== id)
      ),
      activeId: state.activeId === id ? null : state.activeId,
    }))
    return true
  } catch (error) {
    db.reportStorageError('delete session')(error)
    return false
  } finally {
    deletingSessions.delete(id)
    // 删除失败时保留会话，并保存停止生成后的最新状态。
    if (getSession(id)) {
      if (get().importingHistory) {
        unsavedSessions.add(id)
      } else {
        persist(id)
      }
    }
  }
}

export const stopReply = (sessionId: string) => getStreamController(sessionId)?.abort()

/**
 * 提交指定会话的最新草稿；null 表示新建会话。
 * 同步接收成功才清空草稿，附件原件由会话接管；保存失败仍通过保存入口重试。
 */
export const sendMessage = (targetSessionId: string | null) => {
  if (get().importingHistory || !get().ready) {
    return false
  }
  const prepared = prepareDraftMessage(getDraft(targetSessionId), useUploads.getState().tasks)
  if (!prepared) {
    return false
  }
  const { text, files } = prepared
  const now = Date.now()
  let sessionId = targetSessionId
  if (
    sessionId !== null &&
    (deletingSessions.has(sessionId) || getStreamController(sessionId) || !getSession(sessionId))
  ) {
    return false
  }
  const existingSession = sessionId === null ? undefined : getSession(sessionId)
  const target = existingSession ? getSessionTarget(existingSession) : get().newChatTarget
  if (
    !isChatTarget(target) ||
    (isLocalChatTarget(target) && !isConfiguredChatTarget(target)) ||
    (files.some((file) => file.isImage) && !getChatTargetSupportsImages(target))
  ) {
    return false
  }
  if (sessionId === null) {
    const session: Session = {
      id: createId(),
      title: '',
      createdAt: now,
      updatedAt: now,
      messages: [],
      rootMessageId: null,
      chatTarget: { ...target },
    }
    sessionId = session.id
    touchSession(session.id)
    set((state) => ({
      sessions: [toSessionSummary(session), ...state.sessions],
      sessionCache: { ...state.sessionCache, [session.id]: session },
      activeId: session.id,
    }))
  }
  const current = getSession(sessionId)
  if (!current) {
    return false
  }
  const history = getVisibleMessages(current)
  const question: UserMessage = {
    id: createId(),
    role: 'user',
    content: text,
    files: files.map(({ id, serverId, name, size, isImage, mimeType }) => ({
      id,
      serverId,
      name,
      size,
      isImage,
      mimeType,
    })),
    createdAt: now,
  }
  const reply = createReply(target)
  updateSession(sessionId, (session) => ({
    ...appendBranch(session, history.at(-1)?.id ?? null, [question, reply]),
    updatedAt: now,
  }))
  if (files.length > 0) {
    pendingFiles.set(sessionId, [
      ...(pendingFiles.get(sessionId) ?? []),
      ...files.map(({ id, blob }) => ({ id, blob })),
    ])
  }
  persist(sessionId)
  clearSentDraft(targetSessionId)
  void streamReply(sessionId, reply, { history, question })
  return true
}

const generateMediaReply = async (
  sessionId: string,
  initial: AssistantMessage,
  request: {
    kind: MediaKind
    providerId: string
    providerName: string
    model: string
    voice?: string
    count?: number
    size?: string
    workflowId?: string
    prompt: string
  }
) => {
  const controller = new AbortController()
  set((state) => ({ streaming: { ...state.streaming, [sessionId]: controller } }))
  let reply = initial
  try {
    const count =
      request.kind === 'image' || request.kind === 'video'
        ? Math.min(4, Math.max(1, request.count ?? 1))
        : 1
    const isComfyUI = request.providerId === COMFYUI_PROVIDER_ID
    const visualPrompts = isComfyUI
      ? Array.from({ length: count }, () => request.prompt)
      : request.kind === 'image'
        ? await planImagePrompts(request.prompt, count, controller.signal)
        : request.kind === 'video'
          ? await planVideoPrompts(request.prompt, count, controller.signal)
          : []
    const successes: { index: number; mediaId: string; mimeType: string }[] = []
    const failures: string[] = []
    let nextIndex = 0
    const worker = async () => {
      while (true) {
        const index = nextIndex++
        if (index >= count) {
          return
        }
        controller.signal.throwIfAborted()
        try {
          const result = isComfyUI
            ? await generateComfyUIImage(
                {
                  workflowId: request.workflowId ?? request.model,
                  prompt: visualPrompts[index] ?? request.prompt,
                  ...(request.size ? { size: request.size } : {}),
                },
                controller.signal
              )
            : await generateMedia(
                {
                  providerId: request.providerId,
                  model: request.model,
                  kind: request.kind,
                  prompt: visualPrompts[index] ?? request.prompt,
                  ...(request.size ? { size: request.size } : {}),
                  ...(request.kind === 'audio' && request.voice ? { voice: request.voice } : {}),
                },
                controller.signal
              )
          const mediaId = createId()
          const mimeType =
            result.blob.type ||
            (request.kind === 'image'
              ? 'image/png'
              : request.kind === 'video'
                ? 'video/mp4'
                : 'audio/mpeg')
          await db.saveGeneratedMedia({
            id: mediaId,
            kind: request.kind,
            providerId: request.providerId,
            providerName: request.providerName,
            model: request.model,
            voice: request.voice,
            prompt: request.prompt,
            mimeType,
            blob: result.blob,
            createdAt: Date.now() + index,
          })
          successes.push({ index, mediaId, mimeType })
        } catch (error) {
          if (controller.signal.aborted) {
            throw error
          }
          failures.push(error instanceof Error ? error.message : String(error))
        }
      }
    }
    await Promise.all(Array.from({ length: Math.min(2, count) }, () => worker()))
    successes.sort((a, b) => a.index - b.index)
    if (successes.length === 0) {
      throw new Error(failures[0] || 'Media generation failed')
    }
    if (!reply.media) {
      throw new Error('Media reply state is missing')
    }
    reply = {
      ...reply,
      status: 'done',
      media: {
        ...reply.media,
        status: 'done',
        mediaId: successes[0].mediaId,
        mediaIds: successes.map((item) => item.mediaId),
        failureCount: failures.length || undefined,
        failureMessage: failures[0],
        voice: request.voice,
        mimeType: successes[0].mimeType,
      },
    }
    updateSession(sessionId, (session) => ({
      ...session,
      title: session.title || request.prompt.slice(0, 40),
    }))
  } catch (error) {
    if (controller.signal.aborted) {
      reply = {
        ...settleReply(reply, 'stopped', Date.now()),
        media: reply.media ? { ...reply.media, status: 'stopped' } : undefined,
      }
    } else {
      reply = {
        ...settleReply(reply, 'error', Date.now(), {
          kind: error instanceof ApiError ? error.kind : 'protocol',
          message: error instanceof Error ? error.message : String(error),
          status: error instanceof ApiError ? error.status : undefined,
          localMessage: { key: 'mediaGenerationFailed' },
        }),
        media: reply.media ? { ...reply.media, status: 'error' } : undefined,
      }
    }
  } finally {
    updateReply(sessionId, reply)
    set((state) => ({
      streaming: Object.fromEntries(
        Object.entries(state.streaming).filter(([id]) => id !== sessionId)
      ),
    }))
    persist(sessionId)
  }
}

export const sendMediaMessage = (
  targetSessionId: string | null,
  request: {
    kind: MediaKind
    providerId: string
    model: string
    voice?: string
    count?: number
    size?: string
    prompt: string
  }
) => {
  if (get().importingHistory || !get().ready) {
    return false
  }
  const prompt = request.prompt.trim()
  if (!prompt || getDraft(targetSessionId).attachments.length > 0) {
    return false
  }
  const comfyWorkflow =
    request.kind === 'image' && request.providerId === COMFYUI_PROVIDER_ID
      ? useComfyUI.getState().workflows.find((workflow) => workflow.id === request.model)
      : null
  const provider = comfyWorkflow
    ? null
    : useMediaProviders
        .getState()
        .providers.find(
          (item) =>
            item.id === request.providerId &&
            item.kind === request.kind &&
            item.models.includes(request.model)
        )
  if (!provider && !comfyWorkflow) {
    return false
  }

  const now = Date.now()
  let sessionId = targetSessionId
  if (
    sessionId !== null &&
    (deletingSessions.has(sessionId) || getStreamController(sessionId) || !getSession(sessionId))
  ) {
    return false
  }
  if (sessionId === null) {
    const session: Session = {
      id: createId(),
      title: prompt.slice(0, 40),
      createdAt: now,
      updatedAt: now,
      messages: [],
      rootMessageId: null,
    }
    sessionId = session.id
    touchSession(session.id)
    set((state) => ({
      sessions: [toSessionSummary(session), ...state.sessions],
      sessionCache: { ...state.sessionCache, [session.id]: session },
      activeId: session.id,
    }))
  }
  const current = getSession(sessionId)
  if (!current) {
    return false
  }
  const history = getVisibleMessages(current)
  const question: UserMessage = {
    id: createId(),
    role: 'user',
    content: prompt,
    files: [],
    createdAt: now,
  }
  const mediaProviderId = comfyWorkflow ? COMFYUI_PROVIDER_ID : provider?.id
  const mediaProviderName = comfyWorkflow ? 'ComfyUI' : provider?.name
  if (!mediaProviderId || !mediaProviderName) {
    return false
  }
  const selectedVoice =
    provider && request.kind === 'audio'
      ? provider.voices.includes(request.voice ?? '')
        ? request.voice
        : provider.defaultVoice
      : undefined
  const mediaRequest = {
    kind: request.kind,
    providerId: mediaProviderId,
    providerName: mediaProviderName,
    model: comfyWorkflow ? comfyWorkflow.name : request.model,
    workflowId: comfyWorkflow?.id,
    voice: selectedVoice,
    count:
      request.kind === 'image' || request.kind === 'video'
        ? Math.min(4, Math.max(1, request.count ?? 1))
        : 1,
    size: request.size,
    prompt,
  }
  const reply = createMediaReply(mediaRequest)
  updateSession(sessionId, (session) => ({
    ...appendBranch(session, history.at(-1)?.id ?? null, [question, reply]),
    updatedAt: now,
  }))
  persist(sessionId)
  clearSentDraft(targetSessionId)
  void generateMediaReply(sessionId, reply, mediaRequest)
  return true
}

/** 重新生成当前路径上的回答：在原问题下新增版本，不覆盖旧回答和后续对话。 */
export const regenerateReply = (sessionId: string, messageId?: string) => {
  if (get().importingHistory || deletingSessions.has(sessionId)) {
    return
  }
  const session = getSession(sessionId)
  if (!session || getStreamController(sessionId)) {
    return
  }
  const path = getVisibleMessages(session)
  const index =
    messageId === undefined ? path.length - 1 : path.findIndex((m) => m.id === messageId)
  const question = path[index - 1]
  if (question?.role !== 'user' || path[index]?.role !== 'assistant') {
    return
  }
  const history = path.slice(0, index - 1)
  const reply = createReply(getSessionTarget(session))
  updateSession(sessionId, (s) => ({
    ...appendBranch(s, question.id, [reply]),
    updatedAt: Date.now(),
  }))
  persist(sessionId)
  void streamReply(sessionId, reply, { history, question })
}

/** 编辑提问后新增同父版本，保留原文件；旧问题的所有回答与后续对话仍可切回。 */
export const editMessage = (sessionId: string, messageId: string, content: string): boolean => {
  if (get().importingHistory || deletingSessions.has(sessionId)) {
    return false
  }
  const session = getSession(sessionId)
  if (!session || getStreamController(sessionId)) {
    return false
  }
  const path = getVisibleMessages(session)
  const index = path.findIndex((message) => message.id === messageId)
  const previous = path[index]
  const text = content.trim()
  if (previous?.role !== 'user' || (!text && previous.files.length === 0)) {
    return false
  }
  const question: UserMessage = {
    id: createId(),
    role: 'user',
    content: text,
    files: previous.files,
    createdAt: Date.now(),
  }
  const reply = createReply(getSessionTarget(session))
  updateSession(sessionId, (s) => ({
    ...appendBranch(s, path[index - 1]?.id ?? null, [question, reply]),
    updatedAt: Date.now(),
  }))
  persist(sessionId)
  void streamReply(sessionId, reply, { history: path.slice(0, index), question })
  return true
}

export const selectMessageVersion = (sessionId: string, messageId: string) => {
  if (get().importingHistory || deletingSessions.has(sessionId)) {
    return
  }
  if (getStreamController(sessionId)) {
    return
  }
  updateSession(sessionId, (session) => selectVersion(session, messageId))
  persist(sessionId)
}

/** 继续最后一条未完成的回答：保留原消息与开关，仅将新流的内容追加到原块之后。 */
export const continueReply = (sessionId: string, messageId: string) => {
  if (get().importingHistory || deletingSessions.has(sessionId)) {
    return
  }
  const session = getSession(sessionId)
  if (!session || getStreamController(sessionId)) {
    return
  }
  const path = getVisibleMessages(session)
  const question = path.at(-2)
  const previous = path.at(-1)
  if (
    question?.role !== 'user' ||
    previous?.role !== 'assistant' ||
    previous.id !== messageId ||
    !canContinueReply(previous)
  ) {
    return
  }
  const target = getSessionTarget(session)
  if (!sameChatTarget(getReplyTarget(previous), target) || target.provider !== 'deepseek') {
    return
  }
  const { thinking, search } = useSettings.getState()
  const reply: AssistantMessage = {
    ...previous,
    // 未记录请求配置的回复，续写时使用默认模型和当前开关。
    model: target.model,
    target: { ...target },
    thinking: previous.thinking ?? thinking,
    search: previous.search ?? search,
    status: 'pending',
    stopReason: undefined,
    stopDetails: undefined,
    error: undefined,
  }
  updateReply(sessionId, reply)
  updateSession(sessionId, (s) => ({ ...s, updatedAt: Date.now() }))
  persist(sessionId)
  void streamReply(sessionId, reply, { history: path.slice(0, -2), question, prefix: previous })
}

/** 附件补传失败后重试：保留原回答位置，重新补传并请求 */
export const retryUpload = (sessionId: string, messageId: string) => {
  if (get().importingHistory || deletingSessions.has(sessionId)) {
    return
  }
  const session = getSession(sessionId)
  if (!session || getStreamController(sessionId)) {
    return
  }
  const path = getVisibleMessages(session)
  const index = path.findIndex((message) => message.id === messageId)
  const question = path[index - 1]
  const previous = path[index]
  if (
    question?.role !== 'user' ||
    previous?.role !== 'assistant' ||
    previous.error?.kind !== 'upload'
  ) {
    return
  }
  const target = getSessionTarget(session)
  if (target.provider !== 'deepseek' || !sameChatTarget(getReplyTarget(previous), target)) {
    return
  }
  const reply: AssistantMessage = { ...previous, status: 'pending', error: undefined }
  updateReply(sessionId, reply)
  persist(sessionId)
  void streamReply(sessionId, reply, { history: path.slice(0, index - 1), question })
}

type Request = { history: Message[]; question: UserMessage; prefix?: AssistantMessage }

/** 把补传得到的 serverId 写回会话里所有引用同一附件的消息（编辑、重新生成会共用附件） */
const saveServerIds = (sessionId: string, serverIds: Map<string, string>) => {
  if (serverIds.size === 0) {
    return
  }
  updateSession(sessionId, (session) => ({
    ...session,
    messages: session.messages.map((message) =>
      message.role === 'user' && message.files.some((file) => serverIds.has(file.id))
        ? {
            ...message,
            files: message.files.map((file) =>
              serverIds.has(file.id) ? { ...file, serverId: serverIds.get(file.id) ?? null } : file
            ),
          }
        : message
    ),
  }))
  persist(sessionId)
}

/**
 * 附件的服务端 id：已有直接用；正在上传的等待同一任务；否则读取本地原件补传。
 * 本地也没有原件（导入的文档附件只有元数据）时返回 null，该附件只展示、不进入请求。
 */
const loadLocalFileBlob = async (sessionId: string, fileId: string) =>
  pendingFiles.get(sessionId)?.find((file) => file.id === fileId)?.blob ??
  (await db.loadFile(fileId))

const ensureServerId = async (sessionId: string, file: FileAttachment): Promise<string | null> => {
  if (file.serverId) {
    return file.serverId
  }
  const task = useUploads.getState().tasks[file.id]
  if (task?.status === 'done') {
    return task.serverId
  }
  const blob = await loadLocalFileBlob(sessionId, file.id)
  if (!blob) {
    return null
  }
  return uploadAttachment(file.id, blob, file.name, file.isImage)
}

/** 用会话里的最新消息替换请求快照：重传前会重置附件的 serverId，快照必须跟着更新 */
const refreshRequest = (sessionId: string, request: Request): Request => {
  const session = getSession(sessionId)
  if (!session) {
    return request
  }
  const byId = new Map(session.messages.map((message) => [message.id, message]))
  const pick = <T extends Message>(message: T): T =>
    (byId.get(message.id) as T | undefined) ?? message
  return {
    history: request.history.map(pick),
    question: pick(request.question),
    prefix: request.prefix,
  }
}

/**
 * 发送前补齐附件的 serverId。
 * - 本轮提问的附件并行补齐，任一失败则整体失败，已成功的照常写回，重试时复用成功结果；
 * - 历史轮次（仅进入上下文的）中没有 serverId 的附件，多为导入的图片：从最新的消息往前逐张补传，
 *   失败静默跳过，该附件不进入本次请求，下次发送时再试。
 */
const prepareFiles = async (sessionId: string, request: Request, signal: AbortSignal) => {
  const epoch = historyEpoch
  // 服务端判定 file_id 失效时会清掉会话里的 serverId，先用最新消息替换请求快照，
  // 否则快照里仍是旧 id，补传会直接复用它。
  request = refreshRequest(sessionId, request)
  const serverIds = new Map<string, string>()
  // 停止生成立即生效；上传本身不取消（输入框与其他消息可能共用同一任务），完成后照常写回 serverId
  const aborted = new Promise<never>((_, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason), { once: true })
  })
  const uploads = Promise.allSettled(
    request.question.files.map(async (file) => {
      const serverId = await ensureServerId(sessionId, file)
      if (serverId) {
        serverIds.set(file.id, serverId)
      }
    })
  )
  void uploads.then(() => {
    if (epoch === historyEpoch) {
      saveServerIds(sessionId, serverIds)
    }
  })
  const results = await Promise.race([uploads, aborted])
  const failed = results.find((result) => result.status === 'rejected')
  if (failed) {
    throw failed.reason
  }

  const pending = new Map<string, FileAttachment>()
  for (const [user] of getContextRounds(request.history).toReversed()) {
    for (const file of user.files) {
      if (!file.serverId && !serverIds.has(file.id) && !pending.has(file.id)) {
        pending.set(file.id, file)
      }
    }
  }
  for (const file of pending.values()) {
    signal.throwIfAborted()
    try {
      const serverId = await Promise.race([ensureServerId(sessionId, file), aborted])
      if (serverId) {
        serverIds.set(file.id, serverId)
        saveServerIds(sessionId, new Map([[file.id, serverId]]))
      }
    } catch {
      signal.throwIfAborted()
    }
  }

  // 用补齐后的会话重新取历史与提问，保证请求里都是 serverId
  const session = getSession(sessionId)
  const resolve = <T extends Message>(message: T): T =>
    (session?.messages.find((m) => m.id === message.id) as T | undefined) ?? message
  return {
    history: request.history.map(resolve),
    question: resolve(request.question),
    prefix: request.prefix,
  }
}

/** 本次请求实际会用到的服务端 file_id */
const collectServerFileIds = (request: Request): Set<string> => {
  const ids = new Set<string>()
  const add = (files: FileAttachment[]) => {
    for (const file of files) {
      if (file.serverId) {
        ids.add(file.serverId)
      }
    }
  }
  add(request.question.files)
  for (const [user] of getContextRounds(request.history)) {
    add(user.files)
  }
  return ids
}

/**
 * 服务端判定 file_id 失效时，清掉对应附件的 serverId 并丢弃旧的上传任务，
 * 下一次补齐会重新读取本地原件上传。报错里点名了 file_id 就只重置这些，
 * 没点名（如 invalid file_id）则重置本次请求用到的全部附件。
 */
const reuploadInvalidatedFiles = (sessionId: string, request: Request, error: unknown): boolean => {
  if (!(error instanceof ApiError) || !getFileErrorCode(error)) {
    return false
  }
  const mentioned = extractFileIds(error.message)
  // 重试时原始快照里还是上一轮已被清掉的 serverId，先换成会话里的最新消息
  const targets =
    mentioned.length > 0
      ? new Set(mentioned)
      : collectServerFileIds(refreshRequest(sessionId, request))
  const session = getSession(sessionId)
  if (targets.size === 0 || !session) {
    return false
  }
  const localIds: string[] = []
  const messages = session.messages.map((message) => {
    if (message.role !== 'user') {
      return message
    }
    let changed = false
    const files = message.files.map((file) => {
      if (!file.serverId || !targets.has(file.serverId)) {
        return file
      }
      localIds.push(file.id)
      changed = true
      return { ...file, serverId: null }
    })
    return changed ? { ...message, files } : message
  })
  if (localIds.length === 0) {
    return false
  }
  updateSession(sessionId, (current) => ({ ...current, messages }))
  // 上传任务里可能还留着同一个失效的 serverId，清掉后 ensureServerId 才会重新上传
  localIds.forEach(cancelUpload)
  persist(sessionId)
  return true
}

/** 重传前的退避等待；停止生成时立即返回，由调用方按已停止收尾 */
const waitForRetry = (attempt: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    function onAbort() {
      clearTimeout(timer)
      resolve()
    }
    const timer = setTimeout(
      () => {
        signal.removeEventListener('abort', onAbort)
        resolve()
      },
      FILE_RETRY_BASE_DELAY * 2 ** attempt
    )
    signal.addEventListener('abort', onAbort, { once: true })
  })

const isContextOverflowError = (error: unknown) =>
  error instanceof ApiError &&
  error.status === 400 &&
  /context|maximum.{0,20}(length|token)|input.{0,20}(length|token)|too (large|many tokens)|exceed/i.test(
    error.message
  )

const blobToBase64 = async (blob: Blob) => {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let binary = ''
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000))
  }
  return btoa(binary)
}

/**
 * 当前图片优先，剩余额度从最近历史向前补充。
 * 历史中缺少原件或格式不兼容的图片会被跳过，不阻止当前文本请求。
 */
const prepareLmStudioImages = async (
  sessionId: string,
  request: Request,
  target: LocalChatTarget,
  compaction: ContextCompaction | undefined,
  signal: AbortSignal
) => {
  const errorKeys =
    target.provider === 'strata'
      ? {
          unsupported: 'strataImagesUnsupported' as const,
          format: 'strataImageFormat' as const,
          maxSize: 'strataImageMaxSize' as const,
          maxCount: 'strataImageMaxCount' as const,
          totalSize: 'strataImagesTotalSize' as const,
          unavailable: 'strataImageUnavailable' as const,
        }
      : {
          unsupported: 'lmStudioImagesUnsupported' as const,
          format: 'lmStudioImageFormat' as const,
          maxSize: 'lmStudioImageMaxSize' as const,
          maxCount: 'lmStudioImageMaxCount' as const,
          totalSize: 'lmStudioImagesTotalSize' as const,
          unavailable: 'lmStudioImageUnavailable' as const,
        }
  const images = new Map<string, LmStudioImageInput[]>()
  const currentFiles = request.question.files
  if (currentFiles.length > 0 && !target.supportsImages) {
    throw new ApiError('protocol', { key: errorKeys.unsupported })
  }
  if (currentFiles.some((file) => !isLmStudioImage(file.name, file.mimeType))) {
    throw new ApiError('protocol', { key: errorKeys.format })
  }
  if (currentFiles.some((file) => file.size > MAX_LM_STUDIO_IMAGE_MB * 1024 * 1024)) {
    throw new ApiError('protocol', {
      key: errorKeys.maxSize,
      params: { size: MAX_LM_STUDIO_IMAGE_MB },
    })
  }
  if (currentFiles.length > MAX_LM_STUDIO_IMAGES) {
    throw new ApiError('protocol', {
      key: errorKeys.maxCount,
      params: { count: MAX_LM_STUDIO_IMAGES },
    })
  }
  if (
    currentFiles.reduce((total, file) => total + file.size, 0) >
    MAX_LM_STUDIO_IMAGES_TOTAL_MB * 1024 * 1024
  ) {
    throw new ApiError('protocol', {
      key: errorKeys.totalSize,
      params: { size: MAX_LM_STUDIO_IMAGES_TOTAL_MB },
    })
  }
  let count = 0
  let bytes = 0
  const addFiles = async (messageId: string, files: FileAttachment[], required: boolean) => {
    const selected: LmStudioImageInput[] = []
    for (const file of files) {
      signal.throwIfAborted()
      if (
        count >= MAX_LM_STUDIO_IMAGES ||
        bytes + file.size > MAX_LM_STUDIO_IMAGES_TOTAL_MB * 1024 * 1024 ||
        !isLmStudioImage(file.name, file.mimeType) ||
        file.size > MAX_LM_STUDIO_IMAGE_MB * 1024 * 1024
      ) {
        continue
      }
      const blob = await loadLocalFileBlob(sessionId, file.id)
      if (!blob) {
        if (required) {
          throw new ApiError('protocol', { key: errorKeys.unavailable })
        }
        continue
      }
      if (
        blob.size > MAX_LM_STUDIO_IMAGE_MB * 1024 * 1024 ||
        bytes + blob.size > MAX_LM_STUDIO_IMAGES_TOTAL_MB * 1024 * 1024
      ) {
        continue
      }
      selected.push({
        name: file.name,
        mimeType: file.mimeType as 'image/png' | 'image/jpeg',
        dataBase64: await blobToBase64(blob),
      })
      count += 1
      bytes += blob.size
    }
    if (selected.length > 0) {
      images.set(messageId, selected)
    }
  }

  await addFiles(request.question.id, currentFiles, true)
  const rounds = getContextRounds(request.history)
  const boundary = getCompactionBoundary(rounds, compaction) ?? 0
  for (const [user] of rounds.slice(boundary).reverse()) {
    if (count >= MAX_LM_STUDIO_IMAGES) {
      break
    }
    await addFiles(user.id, user.files, false)
  }
  return images
}

/**
 * LM Studio 文本通路：不上传附件、不调用 DeepSeek 摘要或标题生成。
 * 接近上下文上限时只使用现有的本地抽取式摘要，再发送普通文本消息。
 */
const streamLmStudioReply = async (
  sessionId: string,
  initial: AssistantMessage,
  request: Request
) => {
  const target = getReplyTarget(initial)
  if (!isLocalChatTarget(target)) {
    return
  }
  lmStudioTitleTasks.get(sessionId)?.abort()
  lmStudioTitleTasks.delete(sessionId)
  const controller = new AbortController()
  set((state) => ({ streaming: { ...state.streaming, [sessionId]: controller } }))
  let reply = initial
  let compaction = getSession(sessionId)?.contextCompaction
  let frame = 0
  const flush = () => {
    cancelAnimationFrame(frame)
    frame = 0
    updateReply(sessionId, reply)
  }
  streamFlushes.set(sessionId, flush)

  try {
    const latestReminder = request.prefix
      ? request.prefix.latestReminder
      : createLatestReminder(useSettings.getState())
    reply = { ...reply, latestReminder }
    updateReply(sessionId, reply)
    persist(sessionId)
    const currentSession = getSession(sessionId)
    const contextWindow = target.contextWindow
    const systemPrompt = composeLocalChatSystemPrompt(useSettings.getState().globalChatPrompt)
    const usage = getContextUsage({
      session: currentSession,
      history: request.history,
      draftText: request.question.content,
      draftFiles: request.question.files,
      systemPrompt,
      latestReminder,
      contextWindow,
      target,
    })
    const plan = currentSession
      ? planContextCompaction({
          history: request.history,
          compaction,
          contextWindow,
          minimumRounds: 3,
        })
      : null
    if (currentSession && usage.ratio >= AUTO_COMPACT_THRESHOLD && plan) {
      setCompacting(sessionId, true)
      try {
        const summary = buildLocalCompactionSummary(plan)
        if (summary.trim()) {
          let checkpoint = createCompaction(plan, summary, 'local', usage.promptTokens, 0)
          const compactedUsage = getContextUsage({
            session: { ...currentSession, contextCompaction: checkpoint },
            history: request.history,
            draftText: request.question.content,
            draftFiles: request.question.files,
            systemPrompt,
            latestReminder,
            contextWindow,
            target,
          })
          if (compactedUsage.promptTokens < usage.promptTokens) {
            checkpoint = {
              ...checkpoint,
              tokensAfter: compactedUsage.promptTokens,
            }
            updateSession(sessionId, (session) => ({
              ...session,
              contextCompaction: checkpoint,
            }))
            persist(sessionId)
            compaction = checkpoint
          }
        }
      } finally {
        setCompacting(sessionId, false)
      }
    }
    const images = await prepareLmStudioImages(
      sessionId,
      request,
      target,
      compaction,
      controller.signal
    )
    const messages = toLmStudioRequestMessages(
      request.history,
      request.question,
      systemPrompt,
      latestReminder,
      compaction,
      images
    )
    const stream = target.provider === 'strata' ? streamStrataChat : streamLmStudioChat
    for await (const event of stream({ model: target.model, messages }, controller.signal)) {
      const now = Date.now()
      if (event.type === 'thinking') {
        reply = appendLmStudioThinking(reply, event.text, now)
      } else if (event.type === 'delta') {
        reply = appendLmStudioText(reply, event.text, now)
      } else if (event.type === 'usage') {
        const cached = Math.max(0, event.cachedTokens)
        reply = {
          ...reply,
          usage: {
            input_tokens: Math.max(0, event.promptTokens - cached),
            cache_creation_input_tokens: 0,
            cache_read_input_tokens: cached,
            output_tokens: event.completionTokens,
          },
        }
      } else {
        reply = {
          ...reply,
          stopReason:
            event.reason === 'length'
              ? 'max_tokens'
              : event.reason === 'content_filter'
                ? 'refusal'
                : event.reason === 'unsupported_tool_call'
                  ? 'tool_use'
                  : 'end_turn',
        }
      }
      if (document.visibilityState === 'hidden') {
        flush()
      } else {
        frame ||= requestAnimationFrame(flush)
      }
    }
    reply = settleReply(reply, 'done', Date.now())
    startLmStudioTitleTask(
      sessionId,
      target.provider,
      target.model,
      request.history,
      request.question,
      reply
    )
  } catch (error) {
    if (controller.signal.aborted) {
      reply = settleReply(reply, 'stopped', Date.now())
    } else if (error instanceof ApiError) {
      reply = settleReply(reply, 'error', Date.now(), {
        kind: error.kind,
        message: error.message,
        status: error.status,
        localMessage: error.localMessage,
      })
    } else {
      reply = settleReply(reply, 'error', Date.now(), {
        kind: 'protocol',
        message: error instanceof Error ? error.message : String(error),
      })
    }
  } finally {
    streamFlushes.delete(sessionId)
    cancelAnimationFrame(frame)
    updateReply(sessionId, reply)
    set((state) => ({
      streaming: Object.fromEntries(
        Object.entries(state.streaming).filter(([id]) => id !== sessionId)
      ),
      compacting: Object.fromEntries(
        Object.entries(state.compacting).filter(([id]) => id !== sessionId)
      ),
    }))
    persist(sessionId)
  }
}

/**
 * 请求并消费流：先补齐附件的 serverId，再发请求；流式增量按动画帧刷新内存，完成、失败或停止后落盘。
 * 补传失败时回复记为 upload 错误，可重试。
 * 服务端判定 file_id 失效时重新补传后重发，退避重试且次数有上限，超过则按原始报错收尾。
 */
const streamReply = async (sessionId: string, initial: AssistantMessage, request: Request) => {
  const target = getReplyTarget(initial)
  if (isLocalChatTarget(target)) {
    await streamLmStudioReply(sessionId, initial, request)
    return
  }
  const controller = new AbortController()
  if (!getSession(sessionId)?.title) {
    titleRequests.add(controller)
  }
  set((state) => ({ streaming: { ...state.streaming, [sessionId]: controller } }))
  let reply = initial
  let compaction = getSession(sessionId)?.contextCompaction
  let compactionAttempted = false
  let forceCompaction = false
  let frame = 0
  const flush = () => {
    cancelAnimationFrame(frame)
    frame = 0
    updateReply(sessionId, reply)
  }
  streamFlushes.set(sessionId, flush)

  try {
    for (let attempt = 0; ; attempt += 1) {
      /** 附件补齐前出错属于上传失败，请求还没有发出 */
      let preparing = true
      let receivedContent = false
      try {
        const prepared = await prepareFiles(sessionId, request, controller.signal)
        preparing = false
        // 附件就绪后获取本轮信息；续写沿用原回答快照，重新生成的快照独立保存。
        const latestReminder = prepared.prefix
          ? prepared.prefix.latestReminder
          : createLatestReminder(useSettings.getState())
        reply = { ...reply, latestReminder }
        updateReply(sessionId, reply)
        persist(sessionId)
        const currentSession = getSession(sessionId)
        const systemPrompt = composeChatSystemPrompt(useSettings.getState().globalChatPrompt)
        const usage = getContextUsage({
          session: currentSession,
          history: prepared.history,
          draftText: prepared.question.content,
          draftFiles: prepared.question.files,
          systemPrompt,
          latestReminder,
          target,
        })
        if (
          !compactionAttempted &&
          currentSession &&
          (forceCompaction || usage.ratio >= AUTO_COMPACT_THRESHOLD)
        ) {
          compactionAttempted = true
          const plan = planContextCompaction({
            history: prepared.history,
            compaction,
          })
          if (plan) {
            setCompacting(sessionId, true)
            try {
              let summary: string
              let strategy: 'model' | 'local' = 'model'
              try {
                summary = await summarizeContextPlan(plan, target.model, controller.signal)
              } catch (error) {
                controller.signal.throwIfAborted()
                summary = buildLocalCompactionSummary(plan)
                strategy = 'local'
                if (!summary.trim()) {
                  throw error
                }
              }
              let checkpoint = createCompaction(plan, summary, strategy, usage.promptTokens, 0)
              const compactedUsage = getContextUsage({
                session: { ...currentSession, contextCompaction: checkpoint },
                history: prepared.history,
                draftText: prepared.question.content,
                draftFiles: prepared.question.files,
                systemPrompt,
                latestReminder,
                target,
              })
              if (compactedUsage.promptTokens < usage.promptTokens) {
                checkpoint = {
                  ...checkpoint,
                  tokensAfter: compactedUsage.promptTokens,
                }
                updateSession(sessionId, (session) => ({
                  ...session,
                  contextCompaction: checkpoint,
                }))
                persist(sessionId)
                compaction = checkpoint
              }
            } finally {
              setCompacting(sessionId, false)
            }
          }
        }
        const messages = toRequestMessages(
          prepared.history,
          prepared.question,
          prepared.prefix,
          initial.thinking ?? false,
          latestReminder,
          compaction
        )
        const events = streamMessage(
          {
            model: target.model,
            system: systemPrompt,
            messages,
            thinking: { type: initial.thinking ? 'enabled' : 'disabled' },
            safety_check: SAFETY_CHECK,
            tools: serverTools(initial.search ?? false),
            ...(titleRequests.has(controller) ? { title: { enabled: true } } : {}),
          },
          controller.signal
        )
        const blockIndexes = new Map<number, number>()
        for await (const event of events) {
          receivedContent ||= event.type === 'content_block_start'
          if (
            event.type === 'message_delta' &&
            (event.delta.stop_reason === 'end_turn' || event.delta.stop_reason === 'max_tokens') &&
            event.delta.title?.trim() &&
            titleRequests.has(controller) &&
            !controller.signal.aborted &&
            !get().importingHistory
          ) {
            const title = event.delta.title.trim()
            updateSession(sessionId, (session) => (session.title ? session : { ...session, title }))
            titleRequests.delete(controller)
          }
          reply = applyEvent(reply, event, Date.now(), blockIndexes)
          if (document.visibilityState === 'hidden') {
            flush()
          } else {
            frame ||= requestAnimationFrame(flush)
          }
        }
        reply = settleReply(reply, 'done', Date.now())
        break
      } catch (error) {
        if (controller.signal.aborted) {
          reply = settleReply(reply, 'stopped', Date.now())
          break
        }
        if (preparing) {
          reply = settleReply(reply, 'error', Date.now(), {
            kind: 'upload',
            message: '',
            localMessage: describeUploadError(error),
            retryable: isRetryableApiError(error),
          })
          break
        }
        // 估算偏低但服务端已确认上下文溢出时，先压缩再重发一次。
        if (!receivedContent && !compactionAttempted && isContextOverflowError(error)) {
          forceCompaction = true
          continue
        }
        // 附件失效：重新补传后重发。收到过内容块（含丢弃的客户端工具）后不自动重发。
        if (
          attempt < FILE_RETRY_LIMIT &&
          !receivedContent &&
          reuploadInvalidatedFiles(sessionId, request, error)
        ) {
          await waitForRetry(attempt, controller.signal)
          if (controller.signal.aborted) {
            reply = settleReply(reply, 'stopped', Date.now())
            break
          }
          continue
        }
        if (error instanceof ApiError && error.kind === 'interrupted' && reply.stopReason) {
          // 已收到 message_delta 的结束原因，只是缺了结尾的 message_stop
          reply = settleReply(reply, 'done', Date.now())
        } else if (error instanceof ApiError) {
          reply = settleReply(reply, 'error', Date.now(), {
            kind: error.kind,
            message: error.message,
            status: error.status,
            localMessage: error.localMessage,
          })
        } else {
          reply = settleReply(reply, 'error', Date.now(), {
            kind: 'protocol',
            message: error instanceof Error ? error.message : String(error),
          })
        }
        break
      }
    }
  } finally {
    titleRequests.delete(controller)
    streamFlushes.delete(sessionId)
    cancelAnimationFrame(frame)
    updateReply(sessionId, reply)
    set((state) => ({
      streaming: Object.fromEntries(
        Object.entries(state.streaming).filter(([id]) => id !== sessionId)
      ),
      compacting: Object.fromEntries(
        Object.entries(state.compacting).filter(([id]) => id !== sessionId)
      ),
    }))
    persist(sessionId)
  }
}
