import { create } from 'zustand'
import { streamMessage } from '../api/client.js'
import type { ChatModel } from '../api/types.js'
import { createLatestReminder } from '../chat/latestReminder.js'
import { useChatStore } from '../chat/store.js'
import type { UserLocation } from '../location.js'
import { useSettings, type Locale } from '../settings.js'
import {
  AI_GREETING_CACHE_KEY,
  getGreetingSlot,
  parseStoredGreeting,
  sanitizeGreetingText,
  type GreetingSlot,
  type StoredGreeting,
} from './core.js'

type GreetingContext = {
  slot: GreetingSlot
  identity: string
}

type GreetingState = {
  text: string | null
  slotKey: string | null
  identity: string | null
}

const GREETING_MODEL: ChatModel = 'deepseek-flash'
const GREETING_TIMEOUT = 12_000
const GREETING_SYSTEM_PROMPT = `你是 ChatDeepSeek 的欢迎语生成器。
只输出一句自然、友善、简洁的欢迎语，不要解释、标题、引号、Markdown 或换行。
结合用户给出的当前时间、日期、地区和可能的季节或节日；只有确定时才提及节日，不能编造。
问候语必须为 10 至 20 个可见字符（含标点）。使用用户指定的语言。`

const locationIdentity = (location: UserLocation | null) =>
  [location?.region ?? '', location?.province ?? '', location?.city ?? ''].join('/')

const greetingIdentity = (locale: Locale, location: UserLocation | null) =>
  `${locale}|${locationIdentity(location)}`

const currentGreetingContext = (now = new Date()): GreetingContext => {
  const { locale, location } = useSettings.getState()
  return {
    slot: getGreetingSlot(now),
    identity: greetingIdentity(locale, location),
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
  const cached = useSettings.getState().aiGreetingEnabled ? readStoredGreeting(context) : null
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

const cloudGreetingAllowed = () =>
  useSettings.getState().aiGreetingEnabled &&
  useSettings.getState().apiKeyConfigured &&
  useChatStore.getState().newChatTarget.provider === 'deepseek'

const requestKey = ({ slot, identity }: GreetingContext) => `${slot.key}|${identity}`

const adoptGreeting = (text: string | null, context: GreetingContext) => {
  useGreeting.setState({
    text,
    slotKey: context.slot.key,
    identity: context.identity,
  })
}

const abortActiveRequest = () => {
  activeRequest?.controller.abort()
  activeRequest = null
}

const readGreetingMessage = async (
  context: GreetingContext,
  controller: AbortController
): Promise<string | null> => {
  const { locale, location } = useSettings.getState()
  const now = new Date()
  const clock = new Intl.DateTimeFormat(locale, {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(now)
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone
  const reminder = createLatestReminder({ locale, location }, now)
  let text = ''

  const events = streamMessage(
    {
      model: GREETING_MODEL,
      system: GREETING_SYSTEM_PROMPT,
      messages: [
        {
          role: 'user',
          content: [
            `语言：${locale === 'zh-CN' ? '简体中文' : 'English'}`,
            `当前本地时间：${clock}（时区 ${timeZone}）`,
            `当前时段：${context.slot.period}`,
            `日期、星期与地区：${reminder}`,
          ].join('\n'),
        },
      ],
      max_tokens: 48,
      thinking: { type: 'disabled' },
      safety_check: { level: 'high' },
      tools: [],
    },
    controller.signal
  )

  for await (const event of events) {
    if (event.type === 'content_block_start' && event.content_block.type === 'text') {
      text += event.content_block.text
    } else if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
      text += event.delta.text
    }
  }
  return sanitizeGreetingText(text)
}

const generateGreeting = async (
  context: GreetingContext,
  preserveOnFailure = false
): Promise<boolean> => {
  const key = requestKey(context)
  if (!cloudGreetingAllowed() || attemptedKey === key || activeRequest?.key === key) {
    return false
  }
  attemptedKey = key
  const controller = new AbortController()
  activeRequest = { key, controller }
  const timeout = setTimeout(() => controller.abort(), GREETING_TIMEOUT)

  try {
    const text = await readGreetingMessage(context, controller)
    const current = currentGreetingContext()
    if (
      activeRequest?.controller !== controller ||
      !cloudGreetingAllowed() ||
      requestKey(current) !== key
    ) {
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
    const current = currentGreetingContext()
    if (
      activeRequest?.controller === controller &&
      requestKey(current) === key &&
      cloudGreetingAllowed() &&
      !preserveOnFailure
    ) {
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
  const state = useSettings.getState()
  if (!state.aiGreetingEnabled || !state.apiKeyConfigured || !cloudGreetingAllowed()) {
    return false
  }
  const context = currentGreetingContext()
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
  const state = useSettings.getState()
  if (!state.aiGreetingEnabled || !state.apiKeyConfigured || !cloudGreetingAllowed()) {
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
    useGreeting.setState({ text: null, slotKey: null, identity: null })
    scheduleBoundary()
    return
  }
  if (!cloudGreetingAllowed()) {
    abortActiveRequest()
    attemptedKey = null
    scheduleBoundary()
    return
  }

  const cached = readStoredGreeting(context)
  if (cached) {
    if (activeRequest && activeRequest.key !== requestKey(context)) {
      abortActiveRequest()
    }
    adoptGreeting(cached.text, context)
    scheduleBoundary()
    return
  }

  // 启动时 Key 状态尚未返回，先保留可用缓存，避免欢迎页文案短暂闪回默认值。
  if (!state.apiKeyConfigured) {
    abortActiveRequest()
    attemptedKey = null
    scheduleBoundary()
    return
  }

  const current = useGreeting.getState()
  if (current.identity !== context.identity) {
    adoptGreeting(null, context)
  }
  if (activeRequest && activeRequest.key !== requestKey(context)) {
    abortActiveRequest()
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
    if (state.newChatTarget.provider !== previous.newChatTarget.provider) {
      attemptedKey = null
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
    abortActiveRequest()
    if (boundaryTimer !== null) {
      clearTimeout(boundaryTimer)
      boundaryTimer = null
    }
    window.removeEventListener('focus', refresh)
    document.removeEventListener('visibilitychange', onVisibilityChange)
  }
}
