import {
  useEffect,
  useRef,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { useTranslate } from '../../i18n/index.js'
import { IconCloseOutline16 } from '../base/icons.js'
import { IconButton } from '../base/IconButton.js'
import { closeHtmlPreview, useHtmlPreview } from './htmlPreviewState.js'
import styles from './HtmlPreviewPane.module.css'

export const HtmlPreviewPane = ({
  onResize,
}: {
  onResize: (width: number) => void
}) => {
  const t = useTranslate()
  const preview = useHtmlPreview((state) => state.preview)
  const paneRef = useRef<HTMLElement>(null)
  const dragRef = useRef<{
    pointerId: number
    startX: number
    startWidth: number
    cursor: string
    userSelect: string
  } | null>(null)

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

  useEffect(() => {
    if (!preview) {
      return
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        closeHtmlPreview()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [preview])

  useEffect(
    () => () => {
      restoreBodyStyle()
    },
    []
  )

  if (!preview) {
    return null
  }

  return (
    <aside
      ref={paneRef}
      className={styles.pane}
      role="region"
      aria-label={t('htmlPreviewTitle')}
    >
      <div
        className={styles.resizer}
        role="separator"
        tabIndex={0}
        aria-orientation="vertical"
        aria-label={t('htmlResizeSplit')}
        onPointerDown={startResize}
        onPointerMove={moveResize}
        onPointerUp={finishResize}
        onPointerCancel={finishResize}
        onKeyDown={resizeWithKeyboard}
      />
      <div className={styles.header}>
        <span className={styles.title}>{t('htmlPreviewTitle')}</span>
        <div className={styles.actions}>
          <IconButton
            size="m"
            tone="primary"
            icon={<IconCloseOutline16 />}
            tooltip={t('close')}
            onClick={closeHtmlPreview}
          />
        </div>
      </div>
      <iframe
        className={styles.frame}
        title={t('htmlPreviewTitle')}
        srcDoc={preview.code}
        sandbox="allow-scripts allow-forms allow-modals allow-popups"
        referrerPolicy="no-referrer"
      />
    </aside>
  )
}
