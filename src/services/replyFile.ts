const MAX_REPLY_FILE_STEM_LENGTH = 32

const GENERIC_REPLY_TITLES = new Set([
  '总结',
  '概述',
  '概览',
  '回答',
  '结论',
  '分析',
  '建议',
  '正文',
  '结果',
  '简介',
  '说明',
  'summary',
  'overview',
  'answer',
  'conclusion',
  'findings',
  'result',
  'results',
  'analysis',
  'recommendation',
  'recommendations',
  'introduction',
])

/** 虚拟回复文件只用于显示和预览，不写入本地存储；文件名使用可安全展示的本地时间。 */
export const formatReplyFileTimestamp = (createdAt: number) => {
  const date = new Date(createdAt)
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}-${pad(date.getMinutes())}`
}

export const markdownByteLength = (content: string) => new TextEncoder().encode(content).byteLength

export type ReplyFilePresentation = 'hidden' | 'generating' | 'ready'

/**
 * 文件模式从发送开始保持同一形态。纯媒体回复没有文本时不建空文件；
 * 生成中的普通文本回复先显示不可打开的文件卡片，正文完成后原位变为可预览文件。
 */
export const getReplyFilePresentation = ({
  enabled,
  streaming,
  hasMarkdown,
  hasMedia,
}: {
  enabled: boolean
  streaming: boolean
  hasMarkdown: boolean
  hasMedia: boolean
}): ReplyFilePresentation => {
  if (!enabled) {
    return 'hidden'
  }
  if (streaming) {
    return hasMarkdown || !hasMedia ? 'generating' : 'hidden'
  }
  return hasMarkdown ? 'ready' : 'hidden'
}

const stripInlineMarkdown = (value: string) =>
  value
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\[[^\]]*\]/g, '$1')
    .replace(/<https?:\/\/[^>]+>/gi, '')
    .replace(/<\/?[^>]+>/g, '')
    .replace(/`+([^`]*)`+/g, '$1')
    .replace(/[`*_~]/g, '')

const replaceUnsafeFileNameCharacters = (value: string) =>
  Array.from(value, (character) => {
    const code = character.codePointAt(0) ?? 0
    return code <= 0x1f || code === 0x7f || '<>:"/\\|?*'.includes(character) ? ' ' : character
  }).join('')

const normalizeReplyFileStem = (value: string) =>
  replaceUnsafeFileNameCharacters(stripInlineMarkdown(value).normalize('NFKC'))
    .replace(/[。！？!?；;，,、]+/g, ' ')
    .replace(/[—–]+/g, '-')
    .replace(/\s+/g, ' ')
    .replace(/^[\s._-]+|[\s._-]+$/g, '')
    .replace(/\.md$/i, '')
    .trim()

const hasMeaningfulText = (value: string) => {
  const meaningful = value.replace(/[\s\p{P}\p{S}]/gu, '')
  return Array.from(meaningful).length >= 2
}

const trimFileStem = (value: string, limit = MAX_REPLY_FILE_STEM_LENGTH) => {
  const characters = Array.from(value)
  const truncated =
    characters.length > limit ? characters.slice(0, limit).join('').trimEnd() : value
  const stem = truncated.replace(/^[\s._-]+|[\s._-]+$/g, '')
  if (!hasMeaningfulText(stem)) {
    return ''
  }
  return /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(stem) ? `_${stem}` : stem
}

const isGenericReplyTitle = (value: string) =>
  GENERIC_REPLY_TITLES.has(value.toLocaleLowerCase().replace(/[\s\p{P}\p{S}]/gu, ''))

const combineTitleAndHeading = (conversationTitle: string, heading: string) => {
  const headingPart = trimFileStem(heading, 14)
  if (!conversationTitle) {
    return headingPart
  }
  if (
    conversationTitle.toLocaleLowerCase().replace(/[\s\p{P}\p{S}]/gu, '') ===
    heading.toLocaleLowerCase().replace(/[\s\p{P}\p{S}]/gu, '')
  ) {
    return headingPart
  }
  const available = MAX_REPLY_FILE_STEM_LENGTH - Array.from(headingPart).length - 1
  const conversationPart = trimFileStem(conversationTitle, available)
  return conversationPart ? `${conversationPart}-${headingPart}` : headingPart
}

type MarkdownCandidates = {
  heading: string
  body: string
}

const extractMarkdownCandidates = (markdown: string): MarkdownCandidates => {
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n')
  let fenceCharacter = ''
  let fenceLength = 0
  let heading = ''
  let body = ''

  for (let index = 0; index < lines.length; index++) {
    const line = lines[index]
    const fence = line.match(/^\s{0,3}(`{3,}|~{3,})/)
    if (fence) {
      const character = fence[1][0]
      if (!fenceCharacter) {
        fenceCharacter = character
        fenceLength = fence[1].length
      } else if (character === fenceCharacter && fence[1].length >= fenceLength) {
        fenceCharacter = ''
        fenceLength = 0
      }
      continue
    }
    if (fenceCharacter) {
      continue
    }

    const atx = line.match(/^\s{0,3}#{1,6}\s+(.+?)\s*#*\s*$/)
    if (atx) {
      const candidate = normalizeReplyFileStem(atx[1])
      if (!heading && hasMeaningfulText(candidate)) {
        heading = candidate
      }
      continue
    }

    const nextLine = lines[index + 1]
    if (nextLine && /^\s{0,3}(?:=+|-+)\s*$/.test(nextLine)) {
      const candidate = normalizeReplyFileStem(line)
      if (!heading && hasMeaningfulText(candidate)) {
        heading = candidate
      }
      continue
    }

    if (!body) {
      const withoutBlockPrefix = line
        .replace(/^\s{0,3}(?:>\s*)+/, '')
        .replace(/^\s{0,3}(?:[-+*]|\d+[.)])\s+/, '')
      const isMarkdownDivider =
        /^\s*(?:[-*_]\s*){3,}$/.test(line) ||
        /^\s*\|?[\s:|-]+\|?\s*$/.test(line) ||
        /^\s*(?:\$\$|\\\[|\\\]|```|~~~)/.test(line)
      const candidate = isMarkdownDivider ? '' : normalizeReplyFileStem(withoutBlockPrefix)
      if (hasMeaningfulText(candidate)) {
        body = candidate
      }
    }
  }

  return { heading, body }
}

/**
 * 优先从回复内容生成可读名称，不调用模型。对话标题来自现有的自动标题机制，
 * 只在回复标题过于泛化或正文无法提取时参与命名；最终仍失败才使用调用方的时间名称。
 */
export const buildReplyFileName = (
  markdown: string,
  conversationTitle: string,
  fallbackFileName: string
) => {
  const candidates = extractMarkdownCandidates(markdown)
  const conversation = normalizeReplyFileStem(conversationTitle)
  const preferred = candidates.heading || candidates.body

  let stem = ''
  if (preferred) {
    if (isGenericReplyTitle(preferred)) {
      stem = combineTitleAndHeading(conversation, preferred)
      if (!conversation && candidates.body && candidates.body !== preferred) {
        stem = trimFileStem(candidates.body)
      }
    } else {
      stem = trimFileStem(preferred)
    }
  }
  if (!stem && conversation) {
    stem = trimFileStem(conversation)
  }
  return stem ? `${stem}.md` : fallbackFileName
}

/** 清洗额外模型请求返回的单行标题；异常、泛化或不可用的结果回退到本地命名。 */
export const sanitizeGeneratedReplyFileTitle = (value: string) => {
  const line =
    value
      .replace(/```(?:[^\n]*\n)?/g, '')
      .split(/\r?\n/)
      .map((item) => item.trim())
      .find(Boolean) ?? ''
  const cleaned = line
    .replace(/^#{1,6}\s+/, '')
    .replace(/^(?:文件名|标题|回复标题|filename|title)\s*[:：]\s*/i, '')
    .replace(/^[“”"'「」‘’]+|[“”"'「」‘’]+$/gu, '')
  const stem = trimFileStem(normalizeReplyFileStem(cleaned))
  return stem && !isGenericReplyTitle(stem) ? stem : null
}
