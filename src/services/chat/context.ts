import type { MessageParam, MessageUsage } from '../api/types.js'
import {
  getCompactionBoundary,
  getContextRounds,
  getReplyText,
  toRequestMessages,
} from './reply.js'
import type {
  AssistantMessage,
  ContextCompaction,
  FileAttachment,
  Message,
  Session,
  UserMessage,
} from './types.js'
import { getReplyTarget, sameChatTarget, type ChatTarget } from './targets.js'

export { DEEPSEEK_SYSTEM_PROMPT } from './systemPrompt.js'

/** DeepSeek V4 系列共享的上下文容量；与 DSH 的 adapter 默认值一致。 */
export const DEEPSEEK_CONTEXT_WINDOW = 1_000_000
/** 达到 80% 时在下一次发送前自动压缩，给摘要请求和输出留出余量。 */
export const AUTO_COMPACT_THRESHOLD = 0.8
/** 最近对话按容量保留约 18%，其余较早轮次由检查点替代。 */
export const AUTO_COMPACT_RETAIN_RATIO = 0.18
const CJK_CHARACTER = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u
const MESSAGE_OVERHEAD_TOKENS = 5
const TOOL_ENVELOPE_TOKENS = 260
const IMAGE_ATTACHMENT_TOKENS = 1_600
const DOCUMENT_ATTACHMENT_TOKENS = 800

export type ContextBreakdown = {
  systemTokens: number
  userTokens: number
  assistantTokens: number
  attachmentTokens: number
  checkpointTokens: number
  otherTokens: number
  totalTokens: number
}

export type ContextUsageSnapshot = {
  promptTokens: number
  contextWindow: number
  ratio: number
  remainingTokens: number
  breakdown: ContextBreakdown
  requestCount: number
  cacheReadTokens: number
  compactionActive: boolean
  compaction: ContextCompaction | undefined
}

export type ContextUsagePoint = {
  id: string
  createdAt: number
  promptTokens: number
  outputTokens: number
  ratio: number
}

export type ContextCompactionPlan = {
  oldRounds: [UserMessage, AssistantMessage][]
  retainedFromId: string
  coveredThroughId: string
  coveredRounds: number
  existingSummary: string
}

/**
 * 中英混排的保守近似值：CJK 按一字一 token，其余文本按约四字符一 token。
 * 该值只服务占用率与触发判断；存在接口用量时会优先用真实提示词 token。
 */
export const estimateTextTokens = (text: string): number => {
  if (!text) {
    return 0
  }
  let cjk = 0
  let other = 0
  for (const character of text) {
    if (CJK_CHARACTER.test(character)) {
      cjk += 1
    } else if (!/\s/u.test(character)) {
      other += 1
    }
  }
  return Math.max(1, Math.ceil(cjk + other / 4) + MESSAGE_OVERHEAD_TOKENS)
}

export const estimateAttachmentTokens = (files: FileAttachment[]): number =>
  files.reduce(
    (total, file) =>
      total +
      (file.isImage ? IMAGE_ATTACHMENT_TOKENS : DOCUMENT_ATTACHMENT_TOKENS) +
      estimateTextTokens(file.name),
    0
  )

export const formatTokenCount = (tokens: number): string => {
  if (tokens >= 1_000_000) {
    const value = tokens / 1_000_000
    return `${value >= 10 ? value.toFixed(0) : value.toFixed(1)}M`
  }
  if (tokens >= 1_000) {
    const value = tokens / 1_000
    return `${value >= 100 ? value.toFixed(0) : value.toFixed(1)}k`
  }
  return String(Math.max(0, Math.round(tokens)))
}

export const formatTokenExact = (tokens: number): string =>
  new Intl.NumberFormat().format(Math.max(0, Math.round(tokens)))

export const formatUsagePercent = (ratio: number): string => {
  if (ratio > 0 && ratio < 0.01) {
    return '<1'
  }
  return String(Math.min(100, Math.round(Math.max(0, ratio) * 100)))
}

const readLinkTokens = (assistant: AssistantMessage): number =>
  assistant.blocks.reduce(
    (total, block) =>
      block.type === 'server_tool_use' && block.kind === 'read_link'
        ? total + estimateTextTokens(JSON.stringify(block.input))
        : block.type === 'web_fetch_tool_result' && block.kind === 'read_link'
          ? total + estimateTextTokens(JSON.stringify(block.content))
          : total,
    0
  )

export const estimateUserMessageTokens = (message: UserMessage): number =>
  estimateTextTokens(message.content) + estimateAttachmentTokens(message.files)

export const estimateAssistantMessageTokens = (message: AssistantMessage): number =>
  estimateTextTokens(getReplyText(message)) + readLinkTokens(message)

const promptTokensFromUsage = (usage: MessageUsage | undefined): number =>
  usage ? usage.input_tokens + usage.cache_creation_input_tokens + usage.cache_read_input_tokens : 0

const latestPromptUsage = (
  history: Message[],
  target?: ChatTarget
): { usage: MessageUsage; index: number } | null => {
  for (let index = history.length - 1; index >= 0; index -= 1) {
    const message = history[index]
    if (
      message.role === 'assistant' &&
      message.usage &&
      (!target || sameChatTarget(getReplyTarget(message), target))
    ) {
      return { usage: message.usage, index }
    }
  }
  return null
}

const tokenCost = (value: unknown): number => {
  if (typeof value === 'string') {
    return estimateTextTokens(value)
  }
  if (Array.isArray(value)) {
    return value.reduce((total, item) => total + tokenCost(item), 0)
  }
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>
    if (record.type === 'image' || record.type === 'document') {
      return record.type === 'image' ? IMAGE_ATTACHMENT_TOKENS : DOCUMENT_ATTACHMENT_TOKENS
    }
    return Object.entries(record).reduce(
      (total, [key, item]) =>
        key === 'citations' || key === 'encrypted_index'
          ? total
          : total + estimateTextTokens(key) + tokenCost(item),
      0
    )
  }
  return 0
}

const estimateRequestTokens = (
  messages: MessageParam[],
  system: string,
  latestReminder: string | undefined
): number =>
  estimateTextTokens(system) +
  estimateTextTokens(latestReminder ?? '') +
  TOOL_ENVELOPE_TOKENS +
  messages.reduce((total, message) => total + tokenCost(message), 0)

const draftQuestion = (
  sessionId: string | null,
  text: string,
  files: FileAttachment[]
): UserMessage => ({
  id: `draft-${sessionId ?? 'new'}`,
  role: 'user',
  content: text,
  files,
  createdAt: Date.now(),
})

export const getContextUsage = ({
  session,
  history,
  draftText = '',
  draftFiles = [],
  systemPrompt,
  latestReminder,
  contextWindow = DEEPSEEK_CONTEXT_WINDOW,
  target,
}: {
  session?: Session
  history: Message[]
  draftText?: string
  draftFiles?: FileAttachment[]
  systemPrompt: string
  latestReminder?: string
  contextWindow?: number
  /** 只采用同一供应商与模型的真实用量，避免切换后沿用上一模型的上下文比例。 */
  target?: ChatTarget
}): ContextUsageSnapshot => {
  const compaction = session?.contextCompaction
  const question = draftQuestion(session?.id ?? null, draftText, draftFiles)
  const messages = toRequestMessages(
    history,
    question,
    undefined,
    false,
    latestReminder,
    compaction
  )
  const rounds = getContextRounds(history)
  const boundary = getCompactionBoundary(rounds, compaction)
  const retainedRounds = rounds.slice(boundary ?? 0)
  const breakdown: ContextBreakdown = {
    systemTokens: estimateTextTokens(systemPrompt) + estimateTextTokens(latestReminder ?? ''),
    userTokens: estimateTextTokens(draftText),
    assistantTokens: 0,
    attachmentTokens: estimateAttachmentTokens(draftFiles),
    checkpointTokens: boundary === null ? 0 : estimateTextTokens(compaction?.summary ?? ''),
    otherTokens: 0,
    totalTokens: 0,
  }
  for (const [user, assistant] of retainedRounds) {
    breakdown.userTokens += estimateTextTokens(user.content)
    breakdown.attachmentTokens += estimateAttachmentTokens(user.files)
    breakdown.assistantTokens += estimateAssistantMessageTokens(assistant)
  }
  const estimatedBreakdownTokens =
    breakdown.systemTokens +
    breakdown.userTokens +
    breakdown.assistantTokens +
    breakdown.attachmentTokens +
    breakdown.checkpointTokens +
    TOOL_ENVELOPE_TOKENS

  const estimated = estimateRequestTokens(messages, systemPrompt, latestReminder)
  const sample = latestPromptUsage(history, target)
  const actual = sample ? promptTokensFromUsage(sample.usage) : 0
  // 有有效检查点时，旧请求的用量不再代表压缩后的提示词规模。
  const promptTokens = boundary === null ? Math.max(estimated, actual) : estimated
  // 组成明细以总上下文为基准；本地估算不足的部分归入“工具与服务端”。
  if (estimatedBreakdownTokens > promptTokens) {
    const scale = promptTokens / estimatedBreakdownTokens
    breakdown.systemTokens = Math.floor(breakdown.systemTokens * scale)
    breakdown.userTokens = Math.floor(breakdown.userTokens * scale)
    breakdown.assistantTokens = Math.floor(breakdown.assistantTokens * scale)
    breakdown.attachmentTokens = Math.floor(breakdown.attachmentTokens * scale)
    breakdown.checkpointTokens = Math.floor(breakdown.checkpointTokens * scale)
  }
  const categorizedTokens =
    breakdown.systemTokens +
    breakdown.userTokens +
    breakdown.assistantTokens +
    breakdown.attachmentTokens +
    breakdown.checkpointTokens
  breakdown.otherTokens = Math.max(0, promptTokens - categorizedTokens)
  breakdown.totalTokens = categorizedTokens + breakdown.otherTokens
  return {
    promptTokens,
    contextWindow,
    ratio: promptTokens / contextWindow,
    remainingTokens: Math.max(0, contextWindow - promptTokens),
    breakdown,
    requestCount: history.filter(
      (message): message is AssistantMessage =>
        message.role === 'assistant' && promptTokensFromUsage(message.usage) > 0
    ).length,
    cacheReadTokens: boundary === null ? (sample?.usage.cache_read_input_tokens ?? 0) : 0,
    compactionActive: boundary !== null,
    compaction: boundary === null ? undefined : compaction,
  }
}

export const getContextUsageHistory = (
  history: Message[],
  contextWindow = DEEPSEEK_CONTEXT_WINDOW,
  target?: ChatTarget
): ContextUsagePoint[] =>
  history.flatMap((message) => {
    if (
      message.role !== 'assistant' ||
      (target && !sameChatTarget(getReplyTarget(message), target))
    ) {
      return []
    }
    const promptTokens = promptTokensFromUsage(message.usage)
    if (promptTokens === 0) {
      return []
    }
    return [
      {
        id: message.id,
        createdAt: message.createdAt,
        promptTokens,
        outputTokens: message.usage?.output_tokens ?? 0,
        ratio: promptTokens / contextWindow,
      },
    ]
  })

const roundTokens = ([user, assistant]: [UserMessage, AssistantMessage]): number =>
  estimateUserMessageTokens(user) + estimateAssistantMessageTokens(assistant)

export const planContextCompaction = ({
  history,
  compaction,
  contextWindow = DEEPSEEK_CONTEXT_WINDOW,
  retainRatio = AUTO_COMPACT_RETAIN_RATIO,
  minimumRounds = 4,
}: {
  history: Message[]
  compaction?: ContextCompaction
  contextWindow?: number
  retainRatio?: number
  minimumRounds?: number
}): ContextCompactionPlan | null => {
  const rounds = getContextRounds(history)
  const boundary = getCompactionBoundary(rounds, compaction) ?? 0
  if (rounds.length - boundary < minimumRounds) {
    return null
  }

  const retainTokens = Math.floor(contextWindow * retainRatio)
  let keepCount = 0
  let retainedTokens = 0
  for (let index = rounds.length - 1; index >= boundary; index -= 1) {
    const nextTokens = roundTokens(rounds[index])
    if (keepCount >= 2 && retainedTokens + nextTokens > retainTokens) {
      break
    }
    retainedTokens += nextTokens
    keepCount += 1
  }
  const cutoff = rounds.length - Math.max(2, keepCount)
  if (cutoff <= boundary) {
    return null
  }
  const oldRounds = rounds.slice(boundary, cutoff)
  const retained = rounds[cutoff]
  const covered = rounds[cutoff - 1]?.[1]
  if (!retained || !covered) {
    return null
  }
  return {
    oldRounds,
    retainedFromId: retained[0].id,
    coveredThroughId: covered.id,
    coveredRounds: (compaction?.coveredRounds ?? 0) + oldRounds.length,
    existingSummary: boundary > 0 ? (compaction?.summary ?? '') : '',
  }
}

const compactText = (text: string, limit: number): string => {
  const normalized = text.replace(/\s+/g, ' ').trim()
  if (normalized.length <= limit) {
    return normalized
  }
  const head = Math.ceil(limit * 0.72)
  const tail = limit - head
  return `${normalized.slice(0, head)} … ${normalized.slice(-tail)}`
}

/** 模型摘要不可用时的确定性兜底，只保留用户目标和回答要点。 */
export const buildLocalCompactionSummary = (
  plan: ContextCompactionPlan,
  maxCharacters = 48_000
): string => {
  const lines: string[] = []
  if (plan.existingSummary) {
    lines.push('## 此前检查点', plan.existingSummary.trim())
  }
  for (const [user, assistant] of plan.oldRounds) {
    if (lines.join('\n').length >= maxCharacters) {
      break
    }
    lines.push(
      '## 较早轮次',
      `用户目标：${compactText(user.content || user.files.map((file) => file.name).join('、'), 2_400)}`,
      `回答要点：${compactText(getReplyText(assistant), 3_600)}`
    )
  }
  return lines.join('\n').slice(0, maxCharacters).trim()
}

export const createCompaction = (
  plan: ContextCompactionPlan,
  summary: string,
  strategy: ContextCompaction['strategy'],
  tokensBefore: number,
  tokensAfter: number,
  createdAt = Date.now()
): ContextCompaction => ({
  summary: summary.trim(),
  coveredThroughId: plan.coveredThroughId,
  retainedFromId: plan.retainedFromId,
  coveredRounds: plan.coveredRounds,
  createdAt,
  tokensBefore,
  tokensAfter,
  strategy,
})
