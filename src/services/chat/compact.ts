import type { ChatModel, CreateMessageRequest } from '../api/types.js'
import { streamMessage } from '../api/client.js'
import { estimateTextTokens, type ContextCompactionPlan } from './context.js'
import { getReplyText } from './reply.js'

const SUMMARY_INPUT_TOKENS = 280_000
const SUMMARY_SYSTEM_PROMPT =
  'You compress conversation history into a compact, faithful checkpoint. Preserve user intent, decisions, constraints, exact identifiers, file names, errors, and pending work. Never invent facts.'

const SUMMARY_INSTRUCTION = `将以下较早对话压缩成可供下一轮继续工作的检查点。只输出 Markdown，使用以下结构：

## 用户目标与偏好
- 原始目标、后续变化、明确纠正和约束

## 已确认事实与决策
- 关键技术事实、选择、理由和不准违背的约定

## 文件与代码
- 文件路径、标识符、命令、接口、错误原文和关键改动

## 已完成事项
- 已完成且后续不应重复执行的工作

## 未完成事项
- 尚未完成、待确认或明确要求后续处理的内容

要求：
- 简洁、准确，保留数字、URL、路径、函数名和引号内原文。
- 不输出思考过程，不提及“压缩”或这段摘要指令本身。
- 如果某项为空，写“(无)”。
- 如果已有此前检查点，将仍然有效的事实合并，不逐字照抄。`

const compactText = (text: string, limit: number): string => {
  const normalized = text.replace(/\s+/g, ' ').trim()
  if (normalized.length <= limit) {
    return normalized
  }
  return `${normalized.slice(0, Math.ceil(limit * 0.78))} … ${normalized.slice(-Math.floor(limit * 0.22))}`
}

const planTranscript = (plan: ContextCompactionPlan): string => {
  const sections: string[] = []
  if (plan.existingSummary) {
    sections.push(`## 已有检查点\n${plan.existingSummary}`)
  }
  for (const [user, assistant] of plan.oldRounds) {
    const attachments = user.files.map((file) => file.name).join('、')
    sections.push(
      `## 用户\n${compactText(user.content, 20_000)}${attachments ? `\n附件：${attachments}` : ''}`,
      `## 助手\n${compactText(getReplyText(assistant), 30_000)}`
    )
  }
  return sections.join('\n\n')
}

const splitTranscript = (transcript: string): string[] => {
  if (estimateTextTokens(transcript) <= SUMMARY_INPUT_TOKENS) {
    return [transcript]
  }
  const chunks: string[] = []
  let start = 0
  while (start < transcript.length) {
    let end = Math.min(transcript.length, start + SUMMARY_INPUT_TOKENS)
    if (end < transcript.length) {
      const boundary = Math.max(
        transcript.lastIndexOf('\n\n## ', end),
        transcript.lastIndexOf('\n', end)
      )
      if (boundary > start) {
        end = boundary
      }
    }
    chunks.push(transcript.slice(start, end))
    start = end
  }
  return chunks
}

const requestSummary = async (
  previousSummary: string,
  source: string,
  model: ChatModel,
  signal: AbortSignal
): Promise<string> => {
  const body: CreateMessageRequest = {
    model,
    system: SUMMARY_SYSTEM_PROMPT,
    messages: [
      {
        role: 'user',
        content:
          `${previousSummary ? `此前检查点：\n${previousSummary}\n\n` : ''}` +
          `${SUMMARY_INSTRUCTION}\n\n<conversation-to-compact>\n${source}\n</conversation-to-compact>`,
      },
    ],
    thinking: { type: 'disabled' },
    tools: [],
    safety_check: { level: 'high' },
  }
  let summary = ''
  for await (const event of streamMessage(body, signal)) {
    if (event.type === 'content_block_start' && event.content_block.type === 'text') {
      summary += event.content_block.text
    } else if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
      summary += event.delta.text
    }
  }
  if (!summary.trim()) {
    throw new Error('Compaction summary was empty')
  }
  return summary.trim()
}

/**
 * 使用 DeepSeek 自己生成结构化检查点。较长的压缩源会分段滚动合并，
 * 因而一次摘要请求始终为当前窗口保留足够余量。
 */
export const summarizeContextPlan = async (
  plan: ContextCompactionPlan,
  model: ChatModel,
  signal: AbortSignal
): Promise<string> => {
  let summary = ''
  for (const chunk of splitTranscript(planTranscript(plan))) {
    signal.throwIfAborted()
    summary = await requestSummary(summary, chunk, model, signal)
  }
  return summary
}
