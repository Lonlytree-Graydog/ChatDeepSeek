import type { ChatTarget } from '../chat/targets.js'

export const AI_GREETING_CACHE_KEY = 'chat-demo:ai-greeting-cache'
export const MIN_GREETING_CHARACTERS = 10
export const MAX_GREETING_CHARACTERS = 20
export const DEEPSEEK_GREETING_MODEL = 'deepseek-flash'

export type GreetingSource =
  | { provider: 'deepseek'; model: typeof DEEPSEEK_GREETING_MODEL }
  | { provider: 'lmStudio'; model: string }

export type GreetingSourceAvailability = {
  apiKeyConfigured: boolean
  lmStudioConfigured: boolean
  lmStudioModels: readonly string[]
}

export type GreetingPeriod = 'morning' | 'noon' | 'evening' | 'late'

export type GreetingSlot = {
  key: string
  period: GreetingPeriod
  startAt: number
  nextChangeAt: number
}

export type StoredGreeting = {
  version: 1
  slotKey: string
  identity: string
  text: string
  generatedAt: number
}

/** 问候语跟随新对话当前选择的供应商；DeepSeek 仍使用低成本的 flash 模型。 */
export const getGreetingSource = (target: ChatTarget): GreetingSource | null => {
  if (target.provider === 'deepseek') {
    return { provider: 'deepseek', model: DEEPSEEK_GREETING_MODEL }
  }
  const model = target.model.trim()
  return model ? { provider: 'lmStudio', model } : null
}

export const isGreetingSourceAvailable = (
  source: GreetingSource | null,
  availability: GreetingSourceAvailability
) => {
  if (!source) {
    return false
  }
  if (source.provider === 'deepseek') {
    return availability.apiKeyConfigured
  }
  return (
    availability.lmStudioConfigured &&
    availability.lmStudioModels.some((model) => model.trim() === source.model)
  )
}

/**
 * DeepSeek 沿用旧版 identity，升级后可直接复用已有缓存。
 * 本地模型按模型 ID 隔离，避免把其他供应商的文案当成当前模型生成结果。
 */
export const createGreetingIdentity = ({
  locale,
  location,
  source,
}: {
  locale: string
  location: { region: string; province?: string; city?: string } | null
  source: GreetingSource
}) => {
  const base = `${locale}|${[
    location?.region ?? '',
    location?.province ?? '',
    location?.city ?? '',
  ].join('/')}`
  return source.provider === 'lmStudio'
    ? `${base}|${JSON.stringify([source.provider, source.model])}`
    : base
}

const pad = (value: number) => String(value).padStart(2, '0')

const localDayKey = (date: Date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`

const localAt = (date: Date, dayOffset: number, hour: number) => {
  const value = new Date(date.getFullYear(), date.getMonth(), date.getDate() + dayOffset)
  value.setHours(hour, 0, 0, 0)
  return value
}

/**
 * 08、12、18、22 四个时段。22 点问候语持续到次日 08 点，
 * 因此凌晨使用的仍是前一天 22 点的锚点，避免跨夜重复生成。
 */
export const getGreetingSlot = (now = new Date()): GreetingSlot => {
  const hour = now.getHours()
  let period: GreetingPeriod
  let anchor: Date
  let next: Date

  if (hour < 8) {
    period = 'late'
    anchor = localAt(now, -1, 22)
    next = localAt(now, 0, 8)
  } else if (hour < 12) {
    period = 'morning'
    anchor = localAt(now, 0, 8)
    next = localAt(now, 0, 12)
  } else if (hour < 18) {
    period = 'noon'
    anchor = localAt(now, 0, 12)
    next = localAt(now, 0, 18)
  } else if (hour < 22) {
    period = 'evening'
    anchor = localAt(now, 0, 18)
    next = localAt(now, 0, 22)
  } else {
    period = 'late'
    anchor = localAt(now, 0, 22)
    next = localAt(now, 1, 8)
  }

  return {
    key: `${localDayKey(anchor)}T${pad(anchor.getHours())}:00:${period}`,
    period,
    startAt: anchor.getTime(),
    nextChangeAt: next.getTime(),
  }
}

const graphemeCount = (text: string): number => {
  if (typeof Intl.Segmenter === 'function') {
    return Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text))
      .length
  }
  return Array.from(text).length
}

/**
 * 问候语只展示单句话：移除列表符号、成对引号和换行。
 * 少于 10 个或多于 20 个可见字符时返回 null，由界面回退到默认文案。
 */
export const sanitizeGreetingText = (value: string): string | null => {
  const normalized = value
    .replace(/```(?:[^\n]*\n)?/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(?:[-*•]\s*|\d+[.)]\s*)/u, '')
    .replace(/^[“”"'「」‘’]+|[“”"'「」‘’]+$/gu, '')
    .trim()

  const length = graphemeCount(normalized)
  if (length < MIN_GREETING_CHARACTERS || length > MAX_GREETING_CHARACTERS) {
    return null
  }
  return normalized
}

export const parseStoredGreeting = (
  raw: string | null,
  slotKey: string,
  identity: string
): StoredGreeting | null => {
  if (!raw) {
    return null
  }
  try {
    const value: unknown = JSON.parse(raw)
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      return null
    }
    const stored = value as Partial<StoredGreeting>
    const text = typeof stored.text === 'string' ? sanitizeGreetingText(stored.text) : null
    if (
      stored.version !== 1 ||
      stored.slotKey !== slotKey ||
      stored.identity !== identity ||
      !text ||
      typeof stored.generatedAt !== 'number'
    ) {
      return null
    }
    return {
      version: 1,
      slotKey,
      identity,
      text,
      generatedAt: stored.generatedAt,
    }
  } catch {
    return null
  }
}
