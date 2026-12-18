export const LM_STUDIO_TITLE_PROMPT_VERSION = 1

export type LmStudioTitleTurn = {
  user: string
  assistant: string
}

const clip = (value: string, maxCharacters: number) => {
  const characters = Array.from(value.trim())
  return characters.length > maxCharacters
    ? `${characters
        .slice(0, Math.max(1, maxCharacters - 1))
        .join('')
        .trimEnd()}…`
    : characters.join('')
}

const MAX_TITLE_LENGTH = 32

const stripInlineMarkdown = (value: string) =>
  value
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/[`*_~]/g, '')

const normalizeTitle = (value: string) =>
  Array.from(stripInlineMarkdown(value).normalize('NFKC'), (character) => {
    const code = character.codePointAt(0) ?? 0
    return code <= 0x1f || code === 0x7f || '<>:"/\\|?*'.includes(character) ? ' ' : character
  })
    .join('')
    .replace(/[。！？!?；;，,、]+/g, ' ')
    .replace(/[—–]+/g, '-')
    .replace(/\s+/g, ' ')
    .replace(/^[\s._-]+|[\s._-]+$/g, '')
    .replace(/\.md$/i, '')
    .trim()

/** 只发送最近几轮正文，不包含思考内容、附件原件或本地连接配置。 */
export const buildLmStudioConversationTitleInput = (turns: LmStudioTitleTurn[]) =>
  JSON.stringify({
    turns: turns.slice(-3).map((turn) => ({
      user: clip(turn.user, 1200),
      assistant: clip(turn.assistant, 1800),
    })),
  })

const GENERIC_CONVERSATION_TITLES = new Set([
  '对话',
  '对话标题',
  '对话名称',
  '会话',
  '会话标题',
  '会话名称',
  '未命名对话',
  '新对话',
  'conversation',
  'conversationtitle',
  'chat',
  'chattitle',
  'newchat',
  'untitledchat',
  '总结',
  '概述',
  '回答',
  '结论',
  '分析',
  'summary',
  'answer',
  'conclusion',
  'results',
])

export const sanitizeGeneratedConversationTitle = (value: string) => {
  const line =
    value
      .replace(/```(?:[^\n]*\n)?/g, '')
      .split(/\r?\n/)
      .map((item) => item.trim())
      .find(Boolean) ?? ''
  const cleaned = line
    .replace(/^#{1,6}\s+/, '')
    .replace(
      /^(?:对话名称|对话标题|会话名称|会话标题|conversation\s+title|chat\s+title|title)\s*[:：]\s*/i,
      ''
    )
    .replace(/^[“”"'「」‘’]+|[“”"'「」‘’]+$/gu, '')
  const normalized = normalizeTitle(cleaned)
  const title = Array.from(normalized).slice(0, MAX_TITLE_LENGTH).join('').trim()
  const identity = title.toLocaleLowerCase().replace(/[\s\p{P}\p{S}]/gu, '')
  const meaningful = title.replace(/[\s\p{P}\p{S}]/gu, '')
  return Array.from(meaningful).length >= 2 && !GENERIC_CONVERSATION_TITLES.has(identity)
    ? title
    : null
}

export const parseCombinedTitleResponse = (text: string) => {
  const cleaned = text
    .replace(/```(?:json)?\s*/gi, '')
    .replace(/```/g, '')
    .trim()
  const start = cleaned.indexOf('{')
  const end = cleaned.lastIndexOf('}')
  if (start === -1 || end <= start) {
    return { conversationTitle: null, replyFileTitle: null }
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(cleaned.slice(start, end + 1))
  } catch {
    return { conversationTitle: null, replyFileTitle: null }
  }
  if (!parsed || typeof parsed !== 'object') {
    return { conversationTitle: null, replyFileTitle: null }
  }
  const value = parsed as Record<string, unknown>
  return {
    conversationTitle: typeof value.conversationTitle === 'string' ? value.conversationTitle : null,
    replyFileTitle: typeof value.replyFileTitle === 'string' ? value.replyFileTitle : null,
  }
}
