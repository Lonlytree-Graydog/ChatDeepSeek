import { useTranslate } from '../../i18n/index.js'
import { memo, useEffect, useId, useMemo, useReducer, useRef, useState } from 'react'
import Prism from 'prismjs'
import {
  getHighlightLang,
  isHighlightLoaded,
  loadHighlight,
} from '../../services/markdown/highlight.js'
import { prepareHtmlMath } from '../../services/markdown/htmlMath.js'
import { preparePreviewWithFallback } from '../../services/markdown/previewPreparation.js'
import { IconCheckOutline16, IconCopyOutline16, IconDownloadOutline16 } from '../base/icons.js'
import { showToast } from '../base/toastState.js'
import { ZoomablePreview } from '../base/ZoomablePreview.js'
import { copyText } from '../../utils/clipboard.js'
import { closeSearchPanel } from '../search/searchPanelState.js'
import { useHtmlPreviewHandler } from './htmlPreviewContext.js'
import { MermaidDiagram } from './MermaidDiagram.js'
import {
  closeHtmlPreview,
  openHtmlPreview,
  updateHtmlPreview,
  useHtmlPreview,
} from './htmlPreviewState.js'
import styles from './CodeBlock.module.css'

const downloadHtml = (code: string) => {
  const url = URL.createObjectURL(new Blob([code], { type: 'text/html;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'chatdeepseek-preview.html'
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1_000)
}

/** 代码块标题栏：左侧语言名，右侧预览、下载和复制 */
const CodeInfoRow = ({
  code,
  infostring,
  showDiagram,
  onToggleDiagram,
  onPreviewHtml,
  onDownloadHtml,
  htmlActionsDisabled,
  onEnlargeDiagram,
  diagramActionsDisabled,
}: {
  code: string
  infostring: string
  showDiagram: boolean
  onToggleDiagram?: () => void
  onPreviewHtml?: () => void
  onDownloadHtml?: () => void
  htmlActionsDisabled?: boolean
  onEnlargeDiagram?: () => void
  diagramActionsDisabled?: boolean
}) => {
  const t = useTranslate()
  const [copied, setCopied] = useState(false)
  return (
    <div className={styles.container}>
      {onToggleDiagram ? (
        <div className="md-code-block-switch" aria-label={t('mermaidSwitchLabel')}>
          <button
            type="button"
            className={styles.button}
            aria-pressed={showDiagram}
            onClick={() => !showDiagram && onToggleDiagram()}
          >
            {t('mermaidDiagram')}
          </button>
          <button
            type="button"
            className={styles.button}
            aria-pressed={!showDiagram}
            onClick={() => showDiagram && onToggleDiagram()}
          >
            {t('mermaidCode')}
          </button>
        </div>
      ) : (
        <span className={styles.name}>{infostring}</span>
      )}
      <div className={styles.actions}>
        {onPreviewHtml ? (
          <button
            type="button"
            className={styles.button}
            disabled={htmlActionsDisabled}
            title={htmlActionsDisabled ? t('htmlGenerating') : undefined}
            onClick={onPreviewHtml}
          >
            {t('htmlPreview')}
          </button>
        ) : null}
        {onDownloadHtml ? (
          <button
            type="button"
            className={styles.button}
            disabled={htmlActionsDisabled}
            title={htmlActionsDisabled ? t('htmlGenerating') : undefined}
            onClick={onDownloadHtml}
          >
            <IconDownloadOutline16 />
            <span>{t('htmlDownload')}</span>
          </button>
        ) : null}
        {onEnlargeDiagram ? (
          <button
            type="button"
            className={styles.button}
            disabled={diagramActionsDisabled}
            onClick={onEnlargeDiagram}
          >
            {t('mermaidEnlarge')}
          </button>
        ) : null}
        <button
          type="button"
          className={styles.button}
          onClick={async () => {
            if (!(await copyText(code))) {
              showToast({ key: 'copyFailed' })
              return
            }
            setCopied(true)
            setTimeout(() => setCopied(false), 1500)
          }}
        >
          {copied ? <IconCheckOutline16 /> : <IconCopyOutline16 />}
          <span>{t(copied ? 'copied' : 'copy')}</span>
        </button>
      </div>
    </div>
  )
}

/** 代码块：语言包按需加载，不支持或尚未加载的语言按纯文本显示 */
export const CodeBlock = memo(function CodeBlock({
  code,
  infostring,
  loading = false,
}: {
  code: string
  infostring: string
  loading?: boolean
}) {
  const t = useTranslate()
  const nestedHtmlPreview = useHtmlPreviewHandler()
  const previewId = useId()
  const isMermaid = infostring.toLowerCase() === 'mermaid'
  const language = infostring.trim().split(/\s+/, 1)[0]?.toLowerCase()
  const isHtml =
    language === 'html' || language === 'htm' || /^\s*(?:<!doctype\s+html|<html[\s>])/i.test(code)
  const [showDiagram, setShowDiagram] = useState(true)
  const [mermaidSvg, setMermaidSvg] = useState<string | null>(null)
  const [mermaidPreviewOpen, setMermaidPreviewOpen] = useState(false)
  const pendingHtmlPreviewRef = useRef<symbol | null>(null)
  const htmlActionsDisabled = loading || code.trim().length === 0
  // 语言包注册在全局 Prism 上，每次渲染直接判断；加载完成后触发一次重渲染
  const rerender = useReducer((n: number) => n + 1, 0)[1]
  const lang = getHighlightLang(infostring)
  const loaded = lang !== null && isHighlightLoaded(lang)
  useEffect(() => {
    if (lang === null || loaded) {
      return
    }
    let unmounted = false
    loadHighlight(lang).then(() => {
      if (!unmounted) {
        rerender()
      }
    })
    return () => {
      unmounted = true
    }
  }, [lang, loaded, rerender])
  useEffect(() => {
    const preview = useHtmlPreview.getState().preview
    if (preview?.id === previewId) {
      updateHtmlPreview(previewId, code)
    }
  }, [code, previewId])
  useEffect(
    () => () => {
      pendingHtmlPreviewRef.current = null
      if (useHtmlPreview.getState().preview?.id === previewId) {
        closeHtmlPreview()
      }
    },
    [previewId]
  )
  useEffect(() => {
    if (loading && useHtmlPreview.getState().preview?.id === previewId) {
      closeHtmlPreview()
    }
  }, [loading, previewId])
  useEffect(() => {
    if (!showDiagram || !mermaidSvg) {
      setMermaidPreviewOpen(false)
    }
  }, [mermaidSvg, showDiagram])
  const renderedHtml = useMemo(() => {
    const name = lang !== null && loaded ? lang : 'plaintext'
    return Prism.highlight(code, Prism.languages[name], name)
  }, [code, lang, loaded])
  const openPreparedHtmlPreview = async () => {
    if (htmlActionsDisabled || pendingHtmlPreviewRef.current) {
      return
    }
    const request = Symbol()
    pendingHtmlPreviewRef.current = request
    closeSearchPanel()
    const previewCode = await preparePreviewWithFallback(code, prepareHtmlMath)
    if (pendingHtmlPreviewRef.current !== request) {
      return
    }
    pendingHtmlPreviewRef.current = null
    if (nestedHtmlPreview) {
      nestedHtmlPreview(previewId, previewCode)
    } else {
      openHtmlPreview(previewId, previewCode)
    }
  }
  return (
    <div className="md-code-block">
      <div className="md-code-block-banner">
        <CodeInfoRow
          code={code}
          infostring={infostring}
          showDiagram={showDiagram}
          onToggleDiagram={isMermaid ? () => setShowDiagram((show) => !show) : undefined}
          onPreviewHtml={isHtml ? openPreparedHtmlPreview : undefined}
          onDownloadHtml={
            isHtml
              ? () => {
                  if (!htmlActionsDisabled) {
                    downloadHtml(code)
                  }
                }
              : undefined
          }
          htmlActionsDisabled={htmlActionsDisabled}
          onEnlargeDiagram={
            isMermaid && showDiagram ? () => setMermaidPreviewOpen(true) : undefined
          }
          diagramActionsDisabled={!mermaidSvg}
        />
      </div>
      {isMermaid && showDiagram ? (
        <MermaidDiagram code={code} loading={loading} onSvgChange={setMermaidSvg} />
      ) : (
        <pre dangerouslySetInnerHTML={{ __html: renderedHtml }}></pre>
      )}
      {mermaidPreviewOpen && mermaidSvg ? (
        <ZoomablePreview
          title={t('mermaidPreviewTitle')}
          onClose={() => setMermaidPreviewOpen(false)}
        >
          <div className={styles.diagramCanvas} dangerouslySetInnerHTML={{ __html: mermaidSvg }} />
        </ZoomablePreview>
      ) : null}
    </div>
  )
})
