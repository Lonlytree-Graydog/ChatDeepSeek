import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useIsMobile } from '../../app/viewport.js'
import {
  buildMessageVersions,
  getVisibleMessages,
  type MessageVersions,
} from '../../services/chat/branches.js'
import { selectMessageVersion } from '../../services/chat/store.js'
import { canContinueReply } from '../../services/chat/reply.js'
import {
  DEFAULT_DEEPSEEK_TARGET,
  getReplyTarget,
  isChatTarget,
  sameChatTarget,
} from '../../services/chat/targets.js'
import type { Session } from '../../services/chat/types.js'
import { closeSearchPanel } from '../search/searchPanelState.js'
import { useHtmlPreview } from '../markdown/htmlPreviewState.js'
import { closeFilePreview, useFilePreview } from '../filePreview/filePreviewState.js'
import { AssistantMessage } from './AssistantMessage.js'
import { MessageNavigator } from './MessageNavigator.js'
import { ScrollToBottomContext } from './scrollContext.js'
import { UserMessage } from './UserMessage.js'
import type { Message } from '../../services/chat/types.js'
import { useTranslate } from '../../i18n/index.js'

/**
 * 会话共用可重试的附件上传失败入口，覆盖当前提问与历史消息中的附件。
 * 点击后按失败的回答重新补传附件并请求。
 */
const getUploadRetryId = (messages: Message[], streaming: boolean) => {
  const last = messages.at(-1)
  return !streaming &&
    last?.role === 'assistant' &&
    last.status === 'error' &&
    last.error?.kind === 'upload' &&
    last.error.retryable
    ? last.id
    : null
}
import styles from './MessageList.module.css'

/** 距底部小于该值时视为在底部，流式内容增长时跟随 */
const STICKY_THRESHOLD = 40
const EMPTY_VERSIONS: MessageVersions = { ids: [], index: -1 }

export const MessageList = ({
  session,
  streaming,
  footer,
}: {
  session: Session
  streaming: boolean
  footer: React.ReactNode
}) => {
  const t = useTranslate()
  const htmlPreviewOpen = useHtmlPreview((state) => state.preview !== null)
  const filePreviewOpen = useFilePreview((state) => state.target !== null)
  const isMobile = useIsMobile()
  const chatTarget = isChatTarget(session.chatTarget) ? session.chatTarget : DEFAULT_DEEPSEEK_TARGET
  const scrollRef = useRef<HTMLDivElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const stickyRef = useRef(true)
  const scrollTopRef = useRef(0)
  const restoreScrollRef = useRef<{ messageId: string; top: number } | null>(null)
  const messages = getVisibleMessages(session)
  const navigatorItems = messages
    .filter((message) => message.role === 'user')
    .map((message) => {
      const text = message.content.replace(/\s+/g, ' ').trim()
      return {
        id: message.id,
        label: text || message.files[0]?.name || t('untitledChat'),
      }
    })
  const navigatorIdsRef = useRef<string[]>([])
  navigatorIdsRef.current = navigatorItems.map((item) => item.id)
  const lastUserMessageId = navigatorIdsRef.current.at(-1) ?? null
  const [activeMessageId, setActiveMessageId] = useState<string | null>(lastUserMessageId)
  const [previousVersions, setPreviousVersions] = useState(() =>
    buildMessageVersions(session, new Map())
  )
  const versions = useMemo(
    () => buildMessageVersions(session, previousVersions),
    [session, previousVersions]
  )
  if (versions !== previousVersions) {
    setPreviousVersions(versions)
  }
  const lastMessageId = messages.at(-1)?.id
  const scrollToBottom = useCallback(() => {
    const el = scrollRef.current
    if (el && stickyRef.current) {
      el.scrollTop = el.scrollHeight
      scrollTopRef.current = el.scrollTop
    }
  }, [])

  // 内容、键盘和输入框高度变化时，继续遵循当前跟随状态。
  useLayoutEffect(() => {
    const content = contentRef.current
    const scroll = scrollRef.current
    if (!content || !scroll) {
      return
    }
    const observer = new ResizeObserver(scrollToBottom)
    observer.observe(content)
    observer.observe(scroll)
    return () => observer.disconnect()
  }, [isMobile, scrollToBottom])

  // 切换版本后将选择器留在原位置，避免回答长短变化导致操作区跳出视口。
  useLayoutEffect(() => {
    const anchor = restoreScrollRef.current
    const scroll = scrollRef.current
    if (anchor && scroll) {
      const switcher = scroll.querySelector<HTMLElement>(
        `[data-message-version="${CSS.escape(anchor.messageId)}"]`
      )
      if (switcher) {
        scroll.scrollTop += switcher.getBoundingClientRect().top - anchor.top
      }
      restoreScrollRef.current = null
      return
    }
    stickyRef.current = true
    scrollToBottom()
  }, [session.id, lastMessageId, scrollToBottom])

  useEffect(closeSearchPanel, [session.id, lastMessageId])

  useEffect(() => {
    setActiveMessageId(lastUserMessageId)
  }, [session.id, lastUserMessageId])

  const selectVersion = useCallback(
    (messageId: string, anchorTop: number) => {
      if (streaming) {
        return
      }
      restoreScrollRef.current = { messageId, top: anchorTop }
      stickyRef.current = false
      closeSearchPanel()
      if (useFilePreview.getState().target?.origin === 'reply') {
        closeFilePreview()
      }
      selectMessageVersion(session.id, messageId)
    },
    [session.id, streaming]
  )

  // 跨移动端断点时切换滚动层，并保持输入框及当前阅读位置。
  useLayoutEffect(() => {
    const el = scrollRef.current
    if (!el) {
      return
    }
    if (stickyRef.current) {
      scrollToBottom()
    } else {
      el.scrollTop = scrollTopRef.current
    }
    let raf: number | null = null
    const onScroll = () => {
      const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < STICKY_THRESHOLD
      // 仅在用户向上滚动时停止跟随底部，布局或内容增高时保持跟随状态。
      if (nearBottom) {
        stickyRef.current = true
      } else if (el.scrollTop < scrollTopRef.current) {
        stickyRef.current = false
      }
      scrollTopRef.current = el.scrollTop
      if (raf !== null) {
        return
      }
      raf = requestAnimationFrame(() => {
        raf = null
        const ids = navigatorIdsRef.current
        if (ids.length === 0) {
          return
        }
        const scanLine = el.getBoundingClientRect().top + Math.min(120, el.clientHeight / 3)
        let current = ids[0]
        for (const id of ids) {
          const item = el.querySelector<HTMLElement>(`[data-message-id="${CSS.escape(id)}"]`)
          if (!item) {
            continue
          }
          if (item.getBoundingClientRect().top > scanLine) {
            break
          }
          current = id
        }
        setActiveMessageId((previous) => (previous === current ? previous : current))
      })
    }
    el.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      el.removeEventListener('scroll', onScroll)
      if (raf !== null) {
        cancelAnimationFrame(raf)
      }
    }
  }, [isMobile, scrollToBottom])

  const scrollToUserMessage = useCallback((messageId: string) => {
    const scroll = scrollRef.current
    if (!scroll) {
      return
    }
    const message = scroll.querySelector<HTMLElement>(
      `[data-message-id="${CSS.escape(messageId)}"]`
    )
    if (!message) {
      return
    }
    stickyRef.current = false
    setActiveMessageId(messageId)
    const top =
      message.getBoundingClientRect().top -
      scroll.getBoundingClientRect().top +
      scroll.scrollTop -
      12
    scroll.scrollTo({ top: Math.max(0, top), behavior: 'smooth' })
  }, [])

  const lastIndex = messages.length - 1
  const uploadRetryId =
    chatTarget.provider === 'deepseek' ? getUploadRetryId(messages, streaming) : null
  const assistantUserPrompts = new Map<string, string>()
  let latestUserPrompt = ''
  for (const message of messages) {
    if (message.role === 'user') {
      latestUserPrompt = message.content
    } else {
      assistantUserPrompts.set(message.id, latestUserPrompt)
    }
  }
  return (
    <ScrollToBottomContext.Provider value={scrollToBottom}>
      <div ref={isMobile ? undefined : scrollRef} className={styles.container}>
        <div ref={isMobile ? scrollRef : undefined} className={styles.scroll}>
          <div ref={contentRef} className={styles.column}>
            {messages.map((message, index) =>
              message.role === 'user' ? (
                <UserMessage
                  key={message.id}
                  sessionId={session.id}
                  message={message}
                  retryUploadId={uploadRetryId}
                  isFirst={index === 0}
                  isLast={index === lastIndex || index === lastIndex - 1}
                  busy={streaming}
                  versions={versions.get(message.id) ?? EMPTY_VERSIONS}
                  onSelectVersion={selectVersion}
                />
              ) : (
                <AssistantMessage
                  key={message.id}
                  sessionId={session.id}
                  sessionTitle={session.title}
                  userPrompt={assistantUserPrompts.get(message.id) ?? ''}
                  message={message}
                  isLast={index === lastIndex}
                  streaming={streaming && index === lastIndex}
                  busy={streaming}
                  canContinue={
                    canContinueReply(message) &&
                    chatTarget.provider === 'deepseek' &&
                    sameChatTarget(getReplyTarget(message), chatTarget)
                  }
                  versions={versions.get(message.id) ?? EMPTY_VERSIONS}
                  onSelectVersion={selectVersion}
                />
              )
            )}
          </div>
        </div>
        {footer}
        {!isMobile && !htmlPreviewOpen && !filePreviewOpen && navigatorItems.length > 1 ? (
          <MessageNavigator
            items={navigatorItems}
            activeId={activeMessageId}
            onNavigate={scrollToUserMessage}
          />
        ) : null}
      </div>
    </ScrollToBottomContext.Provider>
  )
}
