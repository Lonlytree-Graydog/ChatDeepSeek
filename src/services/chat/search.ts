import type { Message, Session } from './types.js'
import { loadAllSessions } from './db.js'

export type SessionSearchMatch = 'title' | 'message' | 'file'

export type SessionSearchHit = {
  sessionId: string
  title: string
  snippet: string
  updatedAt: number
  match: SessionSearchMatch
}

const SNIPPET_BEFORE = 34
const SNIPPET_AFTER = 76

const normalize = (value: string) => value.toLocaleLowerCase()

const messageText = (message: Message) => {
  if (message.role === 'user') {
    const files = message.files.map((file) => file.name).join('\n')
    return [message.content, files].filter(Boolean).join('\n')
  }
  return message.blocks
    .flatMap((block) => (block.type === 'text' ? [block.text] : []))
    .join('\n')
}

const excerpt = (text: string, index: number, queryLength: number) => {
  const start = Math.max(0, index - SNIPPET_BEFORE)
  const end = Math.min(text.length, index + queryLength + SNIPPET_AFTER)
  const compact = text.slice(start, end).replace(/\s+/g, ' ').trim()
  return `${start > 0 ? '…' : ''}${compact}${end < text.length ? '…' : ''}`
}

const findMessageMatch = (session: Session, query: string) => {
  let best:
    | {
        index: number
        snippet: string
        match: Extract<SessionSearchMatch, 'message' | 'file'>
        score: number
      }
    | undefined

  for (const message of session.messages) {
    const text = messageText(message)
    const index = normalize(text).indexOf(query)
    if (index === -1) {
      continue
    }
    const isFileMatch =
      message.role === 'user' &&
      !normalize(message.content).includes(query) &&
      message.files.some((file) => normalize(file.name).includes(query))
    const score = isFileMatch ? 70 : message.role === 'user' ? 90 : 80
    if (!best || score > best.score) {
      best = {
        index,
        snippet: excerpt(text, index, query.length),
        match: isFileMatch ? 'file' : 'message',
        score,
      }
    }
  }
  return best
}

/** 会话标题优先于消息正文；正文优先于附件名，同类按最近更新排序。 */
export const searchSessionHistory = async (
  rawQuery: string,
  limit = 24
): Promise<SessionSearchHit[]> => {
  const query = normalize(rawQuery.trim())
  if (!query) {
    return []
  }

  const sessions = await loadAllSessions()
  return sessions
    .flatMap((session): (SessionSearchHit & { score: number })[] => {
      const titleIndex = normalize(session.title).indexOf(query)
      if (titleIndex !== -1) {
        return [
          {
            sessionId: session.id,
            title: session.title,
            snippet: '',
            updatedAt: session.updatedAt,
            match: 'title',
            score: titleIndex === 0 ? 140 : 120,
          },
        ]
      }
      const messageMatch = findMessageMatch(session, query)
      if (!messageMatch) {
        return []
      }
      return [
        {
          sessionId: session.id,
          title: session.title,
          snippet: messageMatch.snippet,
          updatedAt: session.updatedAt,
          match: messageMatch.match,
          score: messageMatch.score,
        },
      ]
    })
    .sort((a, b) => b.score - a.score || b.updatedAt - a.updatedAt)
    .slice(0, limit)
    .map((hit) => ({
      sessionId: hit.sessionId,
      title: hit.title,
      snippet: hit.snippet,
      updatedAt: hit.updatedAt,
      match: hit.match,
    }))
}
