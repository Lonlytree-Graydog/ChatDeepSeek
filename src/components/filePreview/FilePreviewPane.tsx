import clsx from 'clsx'
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { useTheme } from '../../app/theme.js'
import { useTranslate } from '../../i18n/index.js'
import { loadFile } from '../../services/chat/db.js'
import {
  decodeFilePreviewText,
  previewSizeLimitMB,
  resolveFilePreviewRoute,
  type FilePreviewRoute,
} from '../../services/filePreview.js'
import { useSettings } from '../../services/settings.js'
import { IconButton } from '../base/IconButton.js'
import { IconChevronLeftOutline14, IconCloseOutline16 } from '../base/icons.js'
import { Markdown } from '../markdown/Markdown.js'
import { HtmlPreviewContext, type HtmlPreviewHandler } from '../markdown/htmlPreviewContext.js'
import { DocumentFilePreview } from './DocumentFilePreview.js'
import { closeFilePreview, useFilePreview, type FilePreviewTarget } from './filePreviewState.js'
import styles from './FilePreviewPane.module.css'

type LoadState =
  | { id: string; status: 'loading' }
  | { id: string; status: 'ready'; blob: Blob }
  | { id: string; status: 'missing' | 'read-failed' | 'unsupported' | 'too-large' }

const PreviewNotice = ({ title, body }: { title: string; body: string }) => (
  <div className={styles.notice} role="status">
    <div className={styles.noticeTitle}>{title}</div>
    <p className={styles.noticeBody}>{body}</p>
  </div>
)

const TextFilePreview = ({ blob, file }: { blob: Blob; file: FilePreviewTarget }) => {
  const t = useTranslate()
  const [result, setResult] = useState<
    | { status: 'loading' }
    | { status: 'ready'; text: string; encoding: string }
    | { status: 'failed' }
  >({ status: 'loading' })

  useEffect(() => {
    let cancelled = false
    setResult({ status: 'loading' })
    void blob
      .arrayBuffer()
      .then((buffer) => {
        if (cancelled) {
          return
        }
        const decoded = decodeFilePreviewText(buffer)
        setResult(
          decoded
            ? { status: 'ready', text: decoded.text, encoding: decoded.encoding }
            : { status: 'failed' }
        )
      })
      .catch(() => {
        if (!cancelled) {
          setResult({ status: 'failed' })
        }
      })
    return () => {
      cancelled = true
    }
  }, [blob])

  if (result.status === 'loading') {
    return <PreviewNotice title={t('filePreviewLoading')} body={t('filePreviewLoadingBody')} />
  }
  if (result.status === 'failed') {
    return (
      <PreviewNotice
        title={t('filePreviewTextFailedTitle')}
        body={t('filePreviewTextFailedBody')}
      />
    )
  }

  return (
    <div className={styles.textView}>
      <div className={styles.textMeta}>
        {t('filePreviewTextEncoding', { encoding: result.encoding })}
      </div>
      <pre
        className={styles.text}
        tabIndex={0}
        aria-label={t('filePreviewTextLabel', { name: file.name })}
      >
        {result.text}
      </pre>
    </div>
  )
}

type NestedHtmlPreview = {
  fileId: string
  id: string
  code: string
}

const MarkdownFilePreview = ({
  file,
  htmlPreview,
  onOpenHtmlPreview,
  onCloseHtmlPreview,
}: {
  file: FilePreviewTarget
  htmlPreview: Pick<NestedHtmlPreview, 'id' | 'code'> | null
  onOpenHtmlPreview: HtmlPreviewHandler
  onCloseHtmlPreview: () => void
}) => {
  const t = useTranslate()
  const markdownRef = useRef<HTMLDivElement>(null)
  const hadHtmlPreviewRef = useRef(false)

  useEffect(() => {
    if (hadHtmlPreviewRef.current && !htmlPreview) {
      requestAnimationFrame(() => markdownRef.current?.focus({ preventScroll: true }))
    }
    hadHtmlPreviewRef.current = !!htmlPreview
  }, [htmlPreview])

  return (
    <HtmlPreviewContext.Provider value={onOpenHtmlPreview}>
      <div className={styles.markdownStage}>
        <div
          ref={markdownRef}
          className={clsx(styles.markdownView, htmlPreview && styles.markdownViewHidden)}
          role="article"
          tabIndex={htmlPreview ? -1 : 0}
          aria-hidden={!!htmlPreview}
          aria-label={t('filePreviewMarkdownLabel', { name: file.name })}
        >
          <Markdown
            className="ds-assistant-message-main-content"
            content={file.markdown?.content ?? ''}
            loading={false}
            cacheKey={`reply-preview-${file.id}`}
            disableLink={false}
            sources={file.markdown?.sources}
          />
        </div>
        {htmlPreview ? (
          <div className={styles.nestedHtmlView}>
            <div className={styles.nestedHtmlHeader}>
              <button
                type="button"
                className={styles.previewBack}
                autoFocus
                onClick={onCloseHtmlPreview}
              >
                <IconChevronLeftOutline14 />
                <span>{t('htmlPreviewBackToMarkdown')}</span>
              </button>
              <span className={styles.nestedHtmlTitle}>{t('htmlPreviewTitle')}</span>
            </div>
            <iframe
              className={styles.nestedHtmlFrame}
              title={`${t('htmlPreviewTitle')} - ${file.name}`}
              srcDoc={htmlPreview.code}
              sandbox="allow-scripts allow-forms allow-modals allow-popups"
              referrerPolicy="no-referrer"
            />
          </div>
        ) : null}
      </div>
    </HtmlPreviewContext.Provider>
  )
}

const LoadedPreview = ({
  blob,
  file,
  route,
  htmlPreview,
  onOpenHtmlPreview,
  onCloseHtmlPreview,
}: {
  blob: Blob
  file: FilePreviewTarget
  route: FilePreviewRoute
  htmlPreview: Pick<NestedHtmlPreview, 'id' | 'code'> | null
  onOpenHtmlPreview: HtmlPreviewHandler
  onCloseHtmlPreview: () => void
}) => {
  const t = useTranslate()
  const theme = useTheme()
  const locale = useSettings((state) => state.locale)

  if (file.markdown) {
    return (
      <MarkdownFilePreview
        file={file}
        htmlPreview={htmlPreview}
        onOpenHtmlPreview={onOpenHtmlPreview}
        onCloseHtmlPreview={onCloseHtmlPreview}
      />
    )
  }

  if (route.kind === 'text') {
    return <TextFilePreview blob={blob} file={file} />
  }

  return (
    <div className={styles.documentView}>
      <DocumentFilePreview
        blob={blob}
        file={file}
        locale={locale}
        theme={theme}
        failedFallback={
          <PreviewNotice
            title={t('filePreviewDocumentFailedTitle')}
            body={t('filePreviewDocumentFailedBody')}
          />
        }
      />
    </div>
  )
}

export const FilePreviewPane = ({ onResize }: { onResize: (width: number) => void }) => {
  const t = useTranslate()
  const target = useFilePreview((state) => state.target)
  const route = useMemo(() => (target ? resolveFilePreviewRoute(target) : null), [target])
  const targetId = target?.id
  const targetSize = target?.size ?? 0
  const targetIsMarkdown = !!target?.markdown
  const targetMarkdownContent = target?.markdown?.content
  const routeKind = route?.kind
  const routeMaxBytes = route?.maxBytes
  const [loadState, setLoadState] = useState<LoadState | null>(null)
  const [nestedHtmlPreview, setNestedHtmlPreview] = useState<NestedHtmlPreview | null>(null)
  const activeHtmlPreview = useMemo(
    () =>
      nestedHtmlPreview && targetId && nestedHtmlPreview.fileId === targetId
        ? { id: nestedHtmlPreview.id, code: nestedHtmlPreview.code }
        : null,
    [nestedHtmlPreview, targetId]
  )
  const paneRef = useRef<HTMLElement>(null)
  const dragRef = useRef<{
    pointerId: number
    startX: number
    startWidth: number
    cursor: string
    userSelect: string
  } | null>(null)

  useEffect(() => {
    setNestedHtmlPreview(null)
  }, [targetId])

  useEffect(() => {
    if (!targetId) {
      setLoadState(null)
      return
    }
    if (!routeKind || routeMaxBytes === undefined) {
      setLoadState({ id: targetId, status: 'unsupported' })
      return
    }
    if (targetSize > routeMaxBytes) {
      setLoadState({ id: targetId, status: 'too-large' })
      return
    }

    if (targetIsMarkdown) {
      const blob = new Blob([targetMarkdownContent ?? ''], { type: 'text/markdown' })
      setLoadState(
        blob.size > routeMaxBytes
          ? { id: targetId, status: 'too-large' }
          : { id: targetId, status: 'ready', blob }
      )
      return
    }

    let cancelled = false
    setLoadState({ id: targetId, status: 'loading' })
    void loadFile(targetId)
      .then((blob) => {
        if (cancelled) {
          return
        }
        if (!blob) {
          setLoadState({ id: targetId, status: 'missing' })
        } else if (blob.size > routeMaxBytes) {
          setLoadState({ id: targetId, status: 'too-large' })
        } else {
          setLoadState({ id: targetId, status: 'ready', blob })
        }
      })
      .catch(() => {
        if (!cancelled) {
          setLoadState({ id: targetId, status: 'read-failed' })
        }
      })
    return () => {
      cancelled = true
    }
  }, [routeKind, routeMaxBytes, targetId, targetIsMarkdown, targetMarkdownContent, targetSize])

  useEffect(() => {
    if (!target) {
      return
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (activeHtmlPreview) {
          event.preventDefault()
          setNestedHtmlPreview(null)
        } else {
          closeFilePreview()
        }
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [activeHtmlPreview, target])

  const openHtmlPreview = useCallback<HtmlPreviewHandler>(
    (id, code) => {
      if (targetId) {
        setNestedHtmlPreview({ fileId: targetId, id, code })
      }
    },
    [targetId]
  )

  const closeNestedHtmlPreview = useCallback(() => {
    setNestedHtmlPreview(null)
  }, [])

  const restoreBodyStyle = () => {
    const drag = dragRef.current
    if (!drag) {
      return
    }
    document.body.style.cursor = drag.cursor
    document.body.style.userSelect = drag.userSelect
    dragRef.current = null
  }

  const startResize = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || !paneRef.current) {
      return
    }
    event.preventDefault()
    event.currentTarget.focus()
    event.currentTarget.setPointerCapture(event.pointerId)
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startWidth: paneRef.current.getBoundingClientRect().width,
      cursor: document.body.style.cursor,
      userSelect: document.body.style.userSelect,
    }
    document.body.style.cursor = 'col-resize'
    document.body.style.userSelect = 'none'
  }

  const moveResize = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) {
      return
    }
    onResize(drag.startWidth + drag.startX - event.clientX)
  }

  const finishResize = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) {
      return
    }
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
    restoreBodyStyle()
  }

  const resizeWithKeyboard = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') {
      return
    }
    event.preventDefault()
    const width = paneRef.current?.getBoundingClientRect().width
    if (width) {
      onResize(width + (event.key === 'ArrowLeft' ? 24 : -24))
    }
  }

  useEffect(
    () => () => {
      restoreBodyStyle()
    },
    []
  )

  if (!target) {
    return null
  }

  let content = <PreviewNotice title={t('filePreviewLoading')} body={t('filePreviewLoadingBody')} />
  if (loadState?.id === target.id) {
    if (loadState.status === 'ready' && route) {
      content = (
        <LoadedPreview
          key={target.id}
          blob={loadState.blob}
          file={target}
          route={route}
          htmlPreview={activeHtmlPreview}
          onOpenHtmlPreview={openHtmlPreview}
          onCloseHtmlPreview={closeNestedHtmlPreview}
        />
      )
    } else if (loadState.status === 'unsupported') {
      content = (
        <PreviewNotice
          title={t('filePreviewUnsupportedTitle')}
          body={t('filePreviewUnsupportedBody')}
        />
      )
    } else if (loadState.status === 'too-large' && route) {
      content = (
        <PreviewNotice
          title={t('filePreviewTooLargeTitle')}
          body={t('filePreviewTooLargeBody', {
            type:
              route.kind === 'text'
                ? t('filePreviewTextType')
                : route.kind === 'office'
                  ? t('filePreviewOfficeType')
                  : 'PDF',
            size: previewSizeLimitMB(route),
          })}
        />
      )
    } else if (loadState.status === 'missing') {
      content = (
        <PreviewNotice title={t('filePreviewMissingTitle')} body={t('filePreviewMissingBody')} />
      )
    } else if (loadState.status === 'read-failed') {
      content = (
        <PreviewNotice
          title={t('filePreviewReadFailedTitle')}
          body={t('filePreviewReadFailedBody')}
        />
      )
    }
  }

  return (
    <aside
      ref={paneRef}
      className={styles.pane}
      role="region"
      aria-label={t('filePreviewPanelLabel', { name: target.name })}
    >
      <div
        className={styles.resizer}
        role="separator"
        tabIndex={0}
        aria-orientation="vertical"
        aria-label={t('filePreviewResizeSplit')}
        onPointerDown={startResize}
        onPointerMove={moveResize}
        onPointerUp={finishResize}
        onPointerCancel={finishResize}
        onKeyDown={resizeWithKeyboard}
      />
      <div className={styles.header}>
        <div className={styles.heading}>
          <span className={styles.title} title={target.name}>
            {target.name}
          </span>
          <span className={styles.readOnly}>{t('filePreviewReadOnly')}</span>
        </div>
        <IconButton
          size="m"
          tone="primary"
          icon={<IconCloseOutline16 />}
          tooltip={t('close')}
          onClick={closeFilePreview}
        />
      </div>
      <div className={styles.content}>{content}</div>
    </aside>
  )
}
