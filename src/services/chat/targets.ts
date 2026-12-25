import type { ChatModel } from '../api/types.js'

export type DeepSeekChatTarget = {
  provider: 'deepseek'
  model: ChatModel
}

export type DeepSeekModelProfile = {
  model: ChatModel
  supportsImages: boolean
  supportsServerTools: boolean
  supportsInlineTitle: boolean
  supportsLatestReminder: boolean
}

export type LmStudioChatTarget = {
  provider: 'lmStudio'
  model: string
  contextWindow: number
  /** 旧会话没有该字段时按不支持图片处理。 */
  supportsImages?: boolean
}

export type StrataChatTarget = {
  provider: 'strata'
  model: string
  contextWindow: number
  supportsImages?: boolean
}

export type LocalChatTarget = LmStudioChatTarget | StrataChatTarget
export type ChatTarget = DeepSeekChatTarget | LocalChatTarget

export const isLocalChatTarget = (target: ChatTarget): target is LocalChatTarget =>
  target.provider === 'lmStudio' || target.provider === 'strata'

export const DEFAULT_DEEPSEEK_TARGET: DeepSeekChatTarget = {
  provider: 'deepseek',
  model: 'deepseek-flash',
}

/** DeepSeek 文本模型的稳定 API ID 与输入能力；默认顺序也是模型菜单的展示顺序。 */
export const DEEPSEEK_CHAT_MODELS = [
  {
    model: 'deepseek-flash',
    supportsImages: true,
    supportsServerTools: true,
    supportsInlineTitle: true,
    supportsLatestReminder: true,
  },
  {
    model: 'deepseek-v4-pro',
    supportsImages: false,
    supportsServerTools: false,
    supportsInlineTitle: false,
    supportsLatestReminder: false,
  },
] as const satisfies readonly DeepSeekModelProfile[]

export const getDeepSeekModelProfile = (model: string): DeepSeekModelProfile | undefined =>
  DEEPSEEK_CHAT_MODELS.find((profile) => profile.model === model)

export const getChatTargetSupportsImages = (target: ChatTarget) =>
  target.provider === 'deepseek'
    ? Boolean(getDeepSeekModelProfile(target.model)?.supportsImages)
    : Boolean(target.supportsImages)

export const isChatTarget = (value: unknown): value is ChatTarget => {
  if (!value || typeof value !== 'object') {
    return false
  }
  const target = value as Partial<ChatTarget>
  if (target.provider === 'deepseek') {
    return typeof target.model === 'string' && Boolean(getDeepSeekModelProfile(target.model))
  }
  const local = target as Partial<LocalChatTarget>
  return (
    (local.provider === 'lmStudio' || local.provider === 'strata') &&
    typeof local.model === 'string' &&
    local.model.trim().length > 0 &&
    typeof local.contextWindow === 'number' &&
    Number.isSafeInteger(local.contextWindow) &&
    local.contextWindow >= 1024 &&
    local.contextWindow <= 2_000_000
  )
}

export const decodeStoredChatTarget = (value: string | null): ChatTarget => {
  if (!value) {
    return { ...DEFAULT_DEEPSEEK_TARGET }
  }
  try {
    const parsed: unknown = JSON.parse(value)
    return isChatTarget(parsed) ? { ...parsed } : { ...DEFAULT_DEEPSEEK_TARGET }
  } catch {
    return { ...DEFAULT_DEEPSEEK_TARGET }
  }
}

export const encodeChatTarget = (target: ChatTarget) => JSON.stringify(target)

export const sameChatTarget = (left: ChatTarget, right: ChatTarget) =>
  left.provider === right.provider &&
  left.model === right.model &&
  (left.provider === 'deepseek' ||
    (isLocalChatTarget(right) &&
      left.contextWindow === right.contextWindow &&
      Boolean(left.supportsImages) === Boolean(right.supportsImages)))

export const getReplyTarget = (reply: {
  target?: ChatTarget
  model: string | null
}): ChatTarget => {
  if (isChatTarget(reply.target)) {
    return reply.target
  }
  return reply.model === 'deepseek-v4-pro'
    ? { provider: 'deepseek', model: 'deepseek-v4-pro' }
    : DEFAULT_DEEPSEEK_TARGET
}
