import { useTranslate } from '../../i18n/index.js'
import clsx from 'clsx'
import { memo, useEffect, useRef } from 'react'
import { IconRefreshOutline16, IconWarningOutline16 } from '../base/icons.js'
import { describeReply } from '../../services/chat/describe.js'
import { continueReply, regenerateReply } from '../../services/chat/store.js'
import { getReplyTarget } from '../../services/chat/targets.js'
import {
  buildReplyFileName,
  formatReplyFileTimestamp,
  getReplyFilePresentation,
  markdownByteLength,
} from '../../services/replyFile.js'
import { replyFileTitleCacheKey } from '../../services/replyFileTitleCore.js'
import { generateReplyFileTitle, useReplyFileTitles } from '../../services/replyFileTitle.js'
import { stopReadAloud } from '../../services/speech/readAloud.js'
import type { AssistantMessage as AssistantMessageType } from '../../services/chat/types.js'
import { useSettings } from '../../services/settings.js'
import { openSettings } from '../settings/settingsDialogState.js'
import { IconButton } from '../base/IconButton.js'
import { Button } from '../base/Button.js'
import { FileCard } from '../files/FileCard.js'
import {
  closeFilePreview,
  openReplyFilePreview,
  updateReplyFilePreviewName,
  useFilePreview,
} from '../filePreview/filePreviewState.js'
import { Markdown } from '../markdown/Markdown.js'
import { SiteThumbnails } from '../search/SiteLogo.js'
import { toggleSearchPanel, useSearchPanel } from '../search/searchPanelState.js'
import { ReadAloudButton } from './ReadAloudButton.js'
import { CopyButton } from './CopyButton.js'
import { DownloadMarkdownButton } from './DownloadMarkdownButton.js'
import { GeneratedMediaMessage } from './GeneratedMedia.js'
import { ReplyArea } from './ReplyArea.js'
import { useReplyView } from './useReplyView.js'
import {
  BranchSwitcher,
  type MessageVersions,
  type SelectMessageVersion,
} from './BranchSwitcher.js'
import styles from './AssistantMessage.module.css'

const TOP_UP_URL = 'https://platform.deepseek.com/top_up'

export const AssistantMessage = memo(function AssistantMessage({
  sessionId,
  sessionTitle,
  userPrompt,
  message,
  isLast,
  streaming,
  busy,
  canContinue,
  versions,
  onSelectVersion,
}: {
  sessionId: string
  sessionTitle: string
  userPrompt: string
  message: AssistantMessageType
  isLast: boolean
  streaming: boolean
  busy: boolean
  canContinue: boolean
  versions: MessageVersions
  onSelectVersion: SelectMessageVersion
}) {
  const t = useTranslate()
  const replyFileId = `reply:${message.id}`
  const replyAsMarkdownFile = useSettings((state) => state.replyAsMarkdownFile)
  const modelReplyFileName = useSettings((state) => state.modelReplyFileName)
  const apiKeyConfigured = useSettings((state) => state.apiKeyConfigured)
  const replyPreviewOpen = useFilePreview((state) => state.target?.id === replyFileId)
  const view = useReplyView(message, streaming)
  const panelEntry = useSearchPanel((state) => state.entry)
  const notice = streaming ? null : describeReply(message)
  // 安全拒绝：已下发的思考与正文按协议丢弃，只显示模板答复。
  const refused = message.stopReason === 'refusal'
  const answer = refused ? null : view.answer
  const responseText = [answer?.text, notice?.presentation === 'response' ? notice.text : null]
    .filter(Boolean)
    .join('\n\n')
  const copyText = responseText || notice?.text
  const markdownText = [answer?.markdown, notice?.presentation === 'response' ? notice.text : null]
    .filter(Boolean)
    .join('\n\n')
  const generatedMedia = message.media
  const replyFilePresentation = getReplyFilePresentation({
    enabled: replyAsMarkdownFile,
    streaming,
    hasMarkdown: !!markdownText,
    hasMedia: !!generatedMedia,
  })
  const showReplyFile = replyFilePresentation !== 'hidden'
  const replyFileReady = replyFilePresentation === 'ready'
  const fallbackReplyFileName = t('replyFileName', {
    time: formatReplyFileTimestamp(message.createdAt),
  })
  const localReplyFileName = buildReplyFileName(markdownText, sessionTitle, fallbackReplyFileName)
  const replyTitleKey = replyFileTitleCacheKey({
    messageId: message.id,
    markdown: markdownText,
    userPrompt,
    conversationTitle: sessionTitle,
  })
  const replyTarget = getReplyTarget(message)
  const generatedReplyTitle = useReplyFileTitles((state) => state.entries[replyTitleKey]?.text)
  const finalReplyFileName =
    modelReplyFileName && generatedReplyTitle ? `${generatedReplyTitle}.md` : localReplyFileName
  const replyFileName = replyFileReady ? finalReplyFileName : fallbackReplyFileName
  const replyFileSize = markdownByteLength(markdownText)
  const canGenerateReplyTitle =
    replyAsMarkdownFile &&
    modelReplyFileName &&
    (replyTarget.provider === 'lmStudio' || apiKeyConfigured) &&
    !streaming &&
    message.status === 'done' &&
    !!markdownText
  const wasStreamingRef = useRef(streaming)

  useEffect(() => {
    updateReplyFilePreviewName(replyFileId, replyFileName)
  }, [replyFileId, replyFileName])

  useEffect(() => {
    const justCompleted = wasStreamingRef.current && !streaming
    wasStreamingRef.current = streaming
    if (!justCompleted || !canGenerateReplyTitle) {
      return
    }
    const controller = new AbortController()
    void generateReplyFileTitle(
      replyTitleKey,
      { conversationTitle: sessionTitle, userPrompt, markdown: markdownText },
      replyTarget,
      controller.signal
    )
    return () => controller.abort()
  }, [
    canGenerateReplyTitle,
    markdownText,
    replyTarget,
    replyTitleKey,
    sessionTitle,
    streaming,
    userPrompt,
  ])
  const waiting =
    streaming &&
    replyFilePresentation === 'hidden' &&
    view.steps.length === 0 &&
    !view.answer &&
    !message.thinking
  const summaryEntry = `${message.id}-summary`
  return (
    <div className={styles.message}>
      {refused ? null : (
        <ReplyArea
          message={message}
          view={view}
          streaming={streaming}
          hasResponse={!!responseText}
        />
      )}
      {showReplyFile ? (
        <div className={styles.replyFile}>
          <FileCard
            name={replyFileName}
            size={replyFileSize}
            status={replyFileReady ? 'done' : 'generating'}
            onOpen={
              replyFileReady
                ? () =>
                    openReplyFilePreview({
                      id: replyFileId,
                      name: replyFileName,
                      size: replyFileSize,
                      mimeType: 'text/markdown',
                      markdown: { content: markdownText, sources: view.sources },
                    })
                : undefined
            }
          />
        </div>
      ) : (
        <>
          {answer ? (
            <Markdown
              className="ds-assistant-message-main-content"
              content={answer.markdown}
              loading={streaming}
              cacheKey={message.id}
              disableLink={false}
              sources={view.sources}
            />
          ) : null}
          {notice?.presentation === 'response' ? (
            <Markdown
              className="ds-assistant-message-main-content"
              content={notice.text}
              loading={false}
              cacheKey={`${message.id}-template`}
              disableLink={false}
            />
          ) : null}
        </>
      )}
      {generatedMedia ? <GeneratedMediaMessage media={generatedMedia} /> : null}
      {waiting && !generatedMedia ? (
        <div className={styles.waiting}>
          {[0, 1, 2].map((index) => (
            <span key={index} className={styles.waitingDot} />
          ))}
        </div>
      ) : null}
      {notice && notice.presentation !== 'response' ? (
        <div className={styles.notice}>
          <IconWarningOutline16 />
          <span>
            {notice.text}
            {notice.action === 'apiKey' ? (
              <>
                {' '}
                <button
                  type="button"
                  className={styles.noticeAction}
                  onClick={() => openSettings('chat')}
                >
                  {t('changeApiKey')}
                </button>
              </>
            ) : null}
            {notice.action === 'topUp' ? (
              <>
                {' '}
                <a
                  className={styles.noticeAction}
                  href={TOP_UP_URL}
                  target="_blank"
                  rel="noreferrer"
                >
                  {t('topUp')}
                </a>
              </>
            ) : null}
          </span>
        </div>
      ) : null}
      {!streaming && !refused && view.searchResults.length > 0 ? (
        <div
          className={clsx(styles.summary, panelEntry === summaryEntry && styles.summaryActive)}
          onClick={() => toggleSearchPanel(summaryEntry, view.searchResults)}
        >
          <SiteThumbnails sources={view.searchResults} />
          <span>
            {t(
              view.searchResults.length === 1 ? 'messageSearchSummary' : 'messageSearchSummaries',
              { count: view.searchResults.length }
            )}
          </span>
        </div>
      ) : null}
      {streaming ? null : (
        <div className={styles.bottom}>
          <BranchSwitcher versions={versions} disabled={busy} onSelect={onSelectVersion} />
          {generatedMedia ? null : (
            <div className={clsx(styles.actions, isLast && styles.alwaysShow)}>
              {copyText ? <CopyButton text={copyText} /> : null}
              {markdownText ? (
                <DownloadMarkdownButton
                  markdown={markdownText}
                  fileName={showReplyFile ? finalReplyFileName : undefined}
                />
              ) : null}
              {responseText && !refused ? (
                <ReadAloudButton messageId={message.id} text={responseText} />
              ) : null}
              <IconButton
                icon={<IconRefreshOutline16 />}
                tooltip={t('regenerate')}
                tooltipPlacement="bottom"
                disabled={busy || refused}
                onClick={() => {
                  stopReadAloud()
                  if (replyPreviewOpen) {
                    closeFilePreview()
                  }
                  regenerateReply(sessionId, message.id)
                }}
              />
            </div>
          )}
          {!generatedMedia && isLast && canContinue ? (
            <Button
              variant="outlined"
              size="s"
              className={styles.continueButton}
              disabled={busy}
              onClick={() => {
                stopReadAloud()
                if (replyPreviewOpen) {
                  closeFilePreview()
                }
                continueReply(sessionId, message.id)
              }}
            >
              {t('continueGenerating')}
            </Button>
          ) : null}
        </div>
      )}
    </div>
  )
})
