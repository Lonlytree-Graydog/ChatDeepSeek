import type { ChatModel } from '../api/types.js'

export type DeepSeekChatTarget = {
  provider: 'deepseek'
  model: ChatModel
}

export type LmStudioChatTarget = {
  provider: 'lmStudio'
  model: string
  contextWindow: number
  /** 旧会话没有该字段时按不支持图片处理。 */
  supportsImages?: boolean
}

export type ChatTarget = DeepSeekChatTarget | LmStudioChatTarget

export const DEFAULT_DEEPSEEK_TARGET: DeepSeekChatTarget = {
  provider: 'deepseek',
  model: 'deepseek-flash',
}

export const isChatTarget = (value: unknown): value is ChatTarget => {
  if (!value || typeof value !== 'object') {
    return false
  }
  const target = value as Partial<ChatTarget>
  if (target.provider === 'deepseek') {
    return target.model === 'deepseek-flash' || target.model === 'deepseek-v4-pro'
  }
  return (
    target.provider === 'lmStudio' &&
    typeof target.model === 'string' &&
    target.model.trim().length > 0 &&
    typeof target.contextWindow === 'number' &&
    Number.isSafeInteger(target.contextWindow) &&
    target.contextWindow >= 1024 &&
    target.contextWindow <= 2_000_000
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
    (right.provider === 'lmStudio' &&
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
