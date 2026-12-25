import type { ChatModel } from '../api/types.js'

export type DeepSeekChatTarget = {
  provider: 'deepseek'
  model: ChatModel
}

export type DeepSeekModelCapability = 'images' | 'serverTools' | 'inlineTitle' | 'latestReminder'

export type DeepSeekModelCapabilities = Readonly<Record<DeepSeekModelCapability, boolean>>

export type DeepSeekModelLabelKey = 'chatModelDeepSeekFlash' | 'chatModelDeepSeekPro'

export type DeepSeekModelProfile = {
  model: ChatModel
  labelKey: DeepSeekModelLabelKey
  capabilities: DeepSeekModelCapabilities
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

const DEEPSEEK_FULL_CAPABILITIES: DeepSeekModelCapabilities = {
  images: true,
  serverTools: true,
  inlineTitle: true,
  latestReminder: true,
}

/**
 * DeepSeek 模型扩展能力的唯一配置点。
 *
 * 请求字段、图片上传、搜索按钮和历史提醒过滤都读取这些开关。官方以后为 V4 Pro 开放某项能力时，
 * 只需把对应值改为 true，并更新交互验证；不需要修改请求构造或界面分支。
 * 维护说明见 docs/deepseek-model-capabilities.md。
 */
const DEEPSEEK_V4_PRO_CAPABILITIES: DeepSeekModelCapabilities = {
  ...DEEPSEEK_FULL_CAPABILITIES,
  images: false,
  serverTools: false,
  inlineTitle: false,
  latestReminder: false,
}

/** 稳定 API ID、能力表和模型菜单顺序。新增 DeepSeek 模型时在这里追加一项。 */
export const DEEPSEEK_CHAT_MODELS = [
  {
    model: 'deepseek-flash',
    labelKey: 'chatModelDeepSeekFlash',
    capabilities: DEEPSEEK_FULL_CAPABILITIES,
  },
  {
    model: 'deepseek-v4-pro',
    labelKey: 'chatModelDeepSeekPro',
    capabilities: DEEPSEEK_V4_PRO_CAPABILITIES,
  },
] as const satisfies readonly DeepSeekModelProfile[]

export const getDeepSeekModelProfile = (model: string): DeepSeekModelProfile | undefined =>
  DEEPSEEK_CHAT_MODELS.find((profile) => profile.model === model)

const DEEPSEEK_MODEL_CAPABILITIES: readonly DeepSeekModelCapability[] = [
  'images',
  'serverTools',
  'inlineTitle',
  'latestReminder',
]

export const getUnsupportedDeepSeekModelCapabilities = (
  profile: DeepSeekModelProfile
): DeepSeekModelCapability[] =>
  DEEPSEEK_MODEL_CAPABILITIES.filter((capability) => !profile.capabilities[capability])

export const requiresDeepSeekProSwitchNotice = (
  current: ChatTarget,
  next: ChatTarget,
  enabled: boolean
) =>
  enabled &&
  next.provider === 'deepseek' &&
  next.model === 'deepseek-v4-pro' &&
  !(current.provider === 'deepseek' && current.model === 'deepseek-v4-pro')

export const getChatTargetSupportsImages = (target: ChatTarget) =>
  target.provider === 'deepseek'
    ? Boolean(getDeepSeekModelProfile(target.model)?.capabilities.images)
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
