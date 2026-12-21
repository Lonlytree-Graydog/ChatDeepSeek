import { create } from 'zustand'
import { streamMessage } from '../api/client.js'
import { streamLmStudioChat, useLmStudioConfig } from '../api/lmStudio.js'
import { streamStrataChat, useStrataConfig } from '../api/strata.js'
import { createLatestReminder } from '../chat/latestReminder.js'
import { useChatStore } from '../chat/store.js'
import type { UserLocation } from '../location.js'
import { useSettings, type Locale } from '../settings.js'
import {
  AI_GREETING_CACHE_KEY,
  DEEPSEEK_GREETING_MODEL,
  createGreetingIdentity,
  getGreetingSlot,
  getGreetingSource,
  isGreetingSourceAvailable,
  parseStoredGreeting,
  sanitizeGreetingText,
  type GreetingSlot,
  type GreetingSource,
  type StoredGreeting,
} from './core.js'

type GreetingContext = {
  slot: GreetingSlot
  identity: string
  source: GreetingSource
}

type GreetingState = {
  text: string | null
  slotKey: string | null
  identity: string | null
}

const DEEPSEEK_GREETING_TIMEOUT = 12_000
const LM_STUDIO_GREETING_TIMEOUT = 30_000
const GREETING_SYSTEM_PROMPT = `你是 ChatDeepSeek 的欢迎语生成器。
只输出一句自然、友善、简洁的欢迎语，不要解释、标题、引号、Markdown 或换行。
结合用户给出的当前时间、日期、地区和可能的季节或节日；只有确定时才提及节日，不能编造。
问候语必须为 10 至 20 个可见字符（含标点）。使用用户指定的语言。`

const greetingIdentity = (locale: Locale, location: UserLocation | null) =>
  createGreetingIdentity({ locale, location })

const currentGreetingContext = (now = new Date()): GreetingContext | null => {
  const { locale, location } = useSettings.getState()
  const source = getGreetingSource(useChatStore.getState().newChatTarget)
  if (!source) {
    return null
  }
  return {
    slot: getGreetingSlot(now),
    identity: greetingIdentity(locale, location),
    source,
  }
}

const readStoredGreeting = (context: GreetingContext): StoredGreeting | null => {
  if (typeof localStorage === 'undefined') {
    return null
  }
  try {
    return parseStoredGreeting(
      localStorage.getItem(AI_GREETING_CACHE_KEY),
      context.slot.key,
      context.identity
    )
  } catch {
    return null
  }
}

const writeStoredGreeting = (cache: StoredGreeting) => {
  if (typeof localStorage === 'undefined') {
    return
  }
  try {
    localStorage.setItem(AI_GREETING_CACHE_KEY, JSON.stringify(cache))
  } catch {
    // 存储不可用时本次会话仍展示已生成的文案
  }
}

const initialGreeting = (): GreetingState => {
  const context = currentGreetingContext()
  const cached =
    context && useSettings.getState().aiGreetingEnabled ? readStoredGreeting(context) : null
  return {
    text: cached?.text ?? null,
    slotKey: cached?.slotKey ?? null,
    identity: cached?.identity ?? null,
  }
}

export const useGreeting = create<GreetingState>(initialGreeting)

let boundaryTimer: ReturnType<typeof setTimeout> | null = null
let activeRequest: { key: string; controller: AbortController } | null = null
let attemptedKey: string | null = null
let initialized = false
let unsubscribeSettings: (() => void) | null = null
let unsubscribeChat: (() => void) | null = null
let unsubscribeLmStudio: (() => void) | null = null
let unsubscribeStrata: (() => void) | null = null

const greetingSourceAvailable = (context: GreetingContext) => {
  const config = useLmStudioConfig.getState().config
  const strataConfig = useStrataConfig.getState().config
  return isGreetingSourceAvailable(context.source, {
    apiKeyConfigured: useSettings.getState().apiKeyConfigured,
    lmStudioConfigured: config.configured,
    lmStudioModels: config.models.map((profile) => profile.model),
    strataConfigured: strataConfig.configured,
    strataModels: strataConfig.models.map((profile) => profile.model),
  })
}

const greetingAllowed = (context: GreetingContext) =>
  useSettings.getState().aiGreetingEnabled && greetingSourceAvailable(context)

const requestKey = (context: GreetingContext | null) =>
  context ? `${context.slot.key}|${context.identity}` : ''

const adoptGreeting = (text: string | null, context: GreetingContext) => {
  useGreeting.setState({
    text,
    slotKey: context.slot.key,
    identity: context.identity,
  })
}

const clearGreeting = () => {
  useGreeting.setState({ text: null, slotKey: null, identity: null })
}

const abortActiveRequest = () => {
  activeRequest?.controller.abort()
  activeRequest = null
}

const requestIsCurrent = (key: string, controller: AbortController) => {
  const current = currentGreetingContext()
  return (
    activeRequest?.controller === controller &&
    current !== null &&
    greetingAllowed(current) &&
    requestKey(current) === key
  )
}

const createGreetingInput = (context: GreetingContext) => {
  const { locale, location } = useSettings.getState()
  const now = new Date()
  const clock = new Intl.DateTimeFormat(locale, {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(now)
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone
  const reminder = createLatestReminder({ locale, location }, now)
  return [
    `语言：${locale === 'zh-CN' ? '简体中文' : 'English'}`,
    `当前本地时间：${clock}（时区 ${timeZone}）`,
    `当前时段：${context.slot.period}`,
    `日期、星期与地区：${reminder}`,
  ].join('\n')
}

const readDeepSeekGreeting = async (input: string, signal: AbortSignal): Promise<string> => {
  let text = ''
  for await (const event of streamMessage(
    {
      model: DEEPSEEK_GREETING_MODEL,
      system: GREETING_SYSTEM_PROMPT,
      messages: [{ role: 'user', content: input }],
      max_tokens: 48,
      thinking: { type: 'disabled' },
      safety_check: { level: 'high' },
      tools: [],
    },
    signal
  )) {
    if (event.type === 'content_block_start' && event.content_block.type === 'text') {
      text += event.content_block.text
    } else if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
      text += event.delta.text
    }
  }
  return text
}

const readLocalGreeting = async (
  provider: 'lmStudio' | 'strata',
  model: string,
  input: string,
  signal: AbortSignal
): Promise<string> => {
  let text = ''
  const stream = provider === 'strata' ? streamStrataChat : streamLmStudioChat
  for await (const event of stream(
    {
      model,
      maxTokens: 48,
      reasoningEffort: 'none',
      messages: [
        { role: 'system', content: GREETING_SYSTEM_PROMPT },
        { role: 'user', content: input },
      ],
    },
    signal
  )) {
    if (event.type === 'delta') {
      text += event.text
    }
  }
  return text
}

const readGreetingMessage = async (
  context: GreetingContext,
  controller: AbortController
): Promise<string | null> => {
  const input = createGreetingInput(context)
  const text =
    context.source.provider !== 'deepseek'
      ? await readLocalGreeting(
          context.source.provider,
          context.source.model,
          input,
          controller.signal
        )
      : await readDeepSeekGreeting(input, controller.signal)
  return sanitizeGreetingText(text)
}

const generateGreeting = async (
  context: GreetingContext,
  preserveOnFailure = false
): Promise<boolean> => {
  const key = requestKey(context)
  if (!greetingAllowed(context) || attemptedKey === key || activeRequest?.key === key) {
    return false
  }
  attemptedKey = key
  const controller = new AbortController()
  activeRequest = { key, controller }
  const timeout = setTimeout(
    () => controller.abort(),
    context.source.provider !== 'deepseek' ? LM_STUDIO_GREETING_TIMEOUT : DEEPSEEK_GREETING_TIMEOUT
  )

  try {
    const text = await readGreetingMessage(context, controller)
    if (!requestIsCurrent(key, controller)) {
      return false
    }
    if (!text) {
      if (!preserveOnFailure) {
        adoptGreeting(null, context)
      }
      return false
    }
    writeStoredGreeting({
      version: 1,
      slotKey: context.slot.key,
      identity: context.identity,
      text,
      generatedAt: Date.now(),
    })
    adoptGreeting(text, context)
    return true
  } catch {
    if (requestIsCurrent(key, controller) && !preserveOnFailure) {
      adoptGreeting(null, context)
    }
    return false
  } finally {
    clearTimeout(timeout)
    if (activeRequest?.controller === controller) {
      activeRequest = null
    }
  }
}

/** 忽略当前时段缓存并重新请求；失败时保留当前文案。 */
export const regenerateGreeting = async (): Promise<boolean> => {
  const context = currentGreetingContext()
  if (!context || !greetingAllowed(context)) {
    return false
  }
  abortActiveRequest()
  attemptedKey = null
  const generated = await generateGreeting(context, true)
  scheduleBoundary()
  return generated
}

const scheduleBoundary = () => {
  if (boundaryTimer !== null) {
    clearTimeout(boundaryTimer)
    boundaryTimer = null
  }
  const context = currentGreetingContext()
  if (!context || !greetingAllowed(context)) {
    return
  }
  const delay = Math.max(50, getGreetingSlot().nextChangeAt - Date.now() + 50)
  boundaryTimer = setTimeout(() => {
    boundaryTimer = null
    syncGreeting()
  }, delay)
}

/** 将显示状态同步到当前时段；跨时段时先保留旧文案，新结果到达后再平滑替换。 */
export const syncGreeting = () => {
  const state = useSettings.getState()
  const context = currentGreetingContext()

  if (!state.aiGreetingEnabled) {
    abortActiveRequest()
    attemptedKey = null
    clearGreeting()
    scheduleBoundary()
    return
  }
  if (!context) {
    abortActiveRequest()
    attemptedKey = null
    clearGreeting()
    scheduleBoundary()
    return
  }

  const cached = readStoredGreeting(context)
  const current = useGreeting.getState()
  if (current.identity !== context.identity || cached) {
    adoptGreeting(cached?.text ?? null, context)
  }
  if (activeRequest && activeRequest.key !== requestKey(context)) {
    abortActiveRequest()
  }
  if (!greetingAllowed(context)) {
    abortActiveRequest()
    attemptedKey = null
    scheduleBoundary()
    return
  }
  if (cached) {
    scheduleBoundary()
    return
  }

  void generateGreeting(context)
  scheduleBoundary()
}

/** 启动问候语时段管理，只注册一次；返回清理函数供应用根组件卸载时调用。 */
export const initGreeting = () => {
  if (initialized) {
    return () => undefined
  }
  initialized = true
  syncGreeting()

  unsubscribeSettings = useSettings.subscribe((state, previous) => {
    if (
      state.aiGreetingEnabled !== previous.aiGreetingEnabled ||
      state.apiKeyConfigured !== previous.apiKeyConfigured ||
      state.locale !== previous.locale ||
      state.location !== previous.location
    ) {
      if (!state.aiGreetingEnabled || !state.apiKeyConfigured) {
        attemptedKey = null
      }
      syncGreeting()
    }
  })

  unsubscribeChat = useChatStore.subscribe((state, previous) => {
    if (
      state.newChatTarget.provider !== previous.newChatTarget.provider ||
      state.newChatTarget.model !== previous.newChatTarget.model
    ) {
      attemptedKey = null
      syncGreeting()
    }
  })

  unsubscribeLmStudio = useLmStudioConfig.subscribe((state, previous) => {
    if (
      state.config.configured !== previous.config.configured ||
      state.config.models !== previous.config.models
    ) {
      syncGreeting()
    }
  })
  unsubscribeStrata = useStrataConfig.subscribe((state, previous) => {
    if (
      state.config.configured !== previous.config.configured ||
      state.config.models !== previous.config.models
    ) {
      syncGreeting()
    }
  })

  const refresh = () => syncGreeting()
  const onVisibilityChange = () => {
    if (document.visibilityState === 'visible') {
      refresh()
    }
  }
  window.addEventListener('focus', refresh)
  document.addEventListener('visibilitychange', onVisibilityChange)

  return () => {
    initialized = false
    unsubscribeSettings?.()
    unsubscribeSettings = null
    unsubscribeChat?.()
    unsubscribeChat = null
    unsubscribeLmStudio?.()
    unsubscribeLmStudio = null
    unsubscribeStrata?.()
    unsubscribeStrata = null
    abortActiveRequest()
    if (boundaryTimer !== null) {
      clearTimeout(boundaryTimer)
      boundaryTimer = null
    }
    window.removeEventListener('focus', refresh)
    document.removeEventListener('visibilitychange', onVisibilityChange)
  }
}
