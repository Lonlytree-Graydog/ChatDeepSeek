export const REPLY_FILE_TITLE_PROMPT_VERSION = 1

const hashText = (text: string, offset: number) => {
  let hash = offset
  for (let index = 0; index < text.length; index++) {
    hash ^= text.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 0).toString(36)
}

const clip = (value: string, maxCharacters: number) =>
  Array.from(value.trim()).slice(0, maxCharacters).join('')

const clipReply = (markdown: string) => {
  const characters = Array.from(markdown.trim())
  if (characters.length <= 4000) {
    return characters.join('')
  }
  return `${characters.slice(0, 3000).join('')}\n…\n${characters.slice(-1000).join('')}`
}

export const replyFileTitleCacheKey = ({
  messageId,
  markdown,
  userPrompt,
  conversationTitle,
}: {
  messageId: string
  markdown: string
  userPrompt: string
  conversationTitle: string
}) => {
  const identity = [
    `v${REPLY_FILE_TITLE_PROMPT_VERSION}`,
    conversationTitle,
    userPrompt,
    markdown,
  ].join('\u0000')
  return `${messageId}:${hashText(identity, 0x811c9dc5)}-${hashText(identity, 0x9e3779b9)}`
}

/** 只发送概括名称所需的文本片段，不包含附件原件或 API 配置。 */
export const buildReplyFileTitleInput = ({
  conversationTitle,
  userPrompt,
  markdown,
}: {
  conversationTitle: string
  userPrompt: string
  markdown: string
}) =>
  JSON.stringify({
    conversationTitle: clip(conversationTitle, 80),
    userQuestion: clip(userPrompt, 1200),
    assistantReply: clipReply(markdown),
  })
