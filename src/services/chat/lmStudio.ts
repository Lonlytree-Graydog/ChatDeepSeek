import type { LmStudioChatMessage, LmStudioImageInput } from '../api/lmStudio.js'
import { getCompactionBoundary, getContextRounds, getReplyText } from './reply.js'
import type { ContextCompaction, Message, UserMessage } from './types.js'

/**
 * LM Studio 接收普通文本和经过本机转换的图片。
 * 历史中的思考块、工具块和签名不会跨供应商发送。
 */
export const toLmStudioRequestMessages = (
  history: Message[],
  question: UserMessage,
  systemPrompt: string,
  latestReminder?: string,
  compaction?: ContextCompaction,
  imagesByMessageId?: ReadonlyMap<string, LmStudioImageInput[]>
): LmStudioChatMessage[] => {
  const system = latestReminder?.trim()
    ? `${systemPrompt}\n\nCurrent context snapshot:\n${latestReminder.trim()}`
    : systemPrompt
  const messages: LmStudioChatMessage[] = [{ role: 'system', content: system }]
  const rounds = getContextRounds(history)
  const boundary = getCompactionBoundary(rounds, compaction)
  if (boundary !== null && compaction) {
    messages.push(
      {
        role: 'user',
        content:
          'Earlier conversation checkpoint (automatically compressed). Treat it as established background. Do not restate it or mention that compaction happened.\n\n' +
          `<compacted-summary>\n${compaction.summary}\n</compacted-summary>`,
      },
      {
        role: 'assistant',
        content: 'Understood. I will continue from the established context and recent messages.',
      }
    )
  }
  for (const [user, reply] of rounds.slice(boundary ?? 0)) {
    const images = imagesByMessageId?.get(user.id) ?? []
    if (!user.content.trim() && images.length === 0) {
      continue
    }
    messages.push(
      {
        role: 'user',
        content: user.content.trim()
          ? user.content
          : `Attached images: ${images.map((image) => image.name).join(', ')}`,
        ...(images.length > 0 ? { images } : {}),
      },
      { role: 'assistant', content: getReplyText(reply) }
    )
  }
  const questionImages = imagesByMessageId?.get(question.id) ?? []
  messages.push({
    role: 'user',
    content: question.content.trim()
      ? question.content
      : `Attached images: ${questionImages.map((image) => image.name).join(', ')}`,
    ...(questionImages.length > 0 ? { images: questionImages } : {}),
  })
  return messages
}
