import clsx from 'clsx'
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import { useTranslate } from '../../i18n/index.js'
import { previewNavigationEdge, type PreviewNavigationEdge } from './previewNavigation.js'
import {
  IconChevronLeftOutline14,
  IconChevronRightOutline14,
  IconCloseOutline16,
  IconRotateLeftOutline16,
  IconRotateRightOutline16,
} from './icons.js'
import { IconButton } from './IconButton.js'
import styles from './ZoomablePreview.module.css'

const MIN_ZOOM = 0.25
const MAX_ZOOM = 8

type View = {
  scale: number
  x: number
  y: number
  rotation: number
}

const clamp = (value: number, minimum: number, maximum: number) =>
  Math.min(maximum, Math.max(minimum, value))

export const ZoomablePreview = ({
  title,
  onClose,
  allowRotate = false,
  contentKey,
  counter,
  onPrevious,
  onNext,
  children,
}: {
  title: string
  onClose: () => void
  /** 仅图片查看器显示旋转控制，图表等其他内容保持原交互。 */
  allowRotate?: boolean
  /** 内容切换时重置缩放和旋转，同时保留查看器自身的界面状态。 */
  contentKey?: string
  /** 多图预览时显示当前位置，例如 2 / 8。 */
  counter?: string
  onPrevious?: () => void
  onNext?: () => void
  children: ReactNode
}) => {
  const t = useTranslate()
  const viewportRef = useRef<HTMLDivElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const [view, setView] = useState<View>({ scale: 1, x: 0, y: 0, rotation: 0 })
  const [navigationEdge, setNavigationEdge] = useState<PreviewNavigationEdge | null>(null)
  const viewRef = useRef(view)
  viewRef.current = view
  const [dragging, setDragging] = useState(false)
  const dragRef = useRef<{
    pointerId: number
    startX: number
    startY: number
    startView: View
    cursor: string
    userSelect: string
    startedOnBackground: boolean
    moved: boolean
  } | null>(null)

  useLayoutEffect(() => {
    const initial = { scale: 1, x: 0, y: 0, rotation: 0 }
    viewRef.current = initial
    setView(initial)
  }, [contentKey])

  const applyView = useCallback((candidate: View) => {
    const viewport = viewportRef.current
    const stage = stageRef.current
    let next = candidate
    if (viewport && stage) {
      // Allow any content edge to reach the viewport center, even when the
      // scaled content is still smaller than the viewport.
      const quarterTurn = Math.abs(candidate.rotation % 180) === 90
      const maxX = ((quarterTurn ? stage.offsetHeight : stage.offsetWidth) * candidate.scale) / 2
      const maxY = ((quarterTurn ? stage.offsetWidth : stage.offsetHeight) * candidate.scale) / 2
      next = {
        ...candidate,
        x: clamp(candidate.x, -maxX, maxX),
        y: clamp(candidate.y, -maxY, maxY),
      }
    }
    viewRef.current = next
    setView(next)
  }, [])

  const zoomAt = useCallback(
    (clientX: number, clientY: number, factor: number) => {
      const viewport = viewportRef.current
      if (!viewport) {
        return
      }
      const current = viewRef.current
      const nextScale = clamp(current.scale * factor, MIN_ZOOM, MAX_ZOOM)
      if (Math.abs(nextScale - current.scale) < 0.001) {
        return
      }
      const rect = viewport.getBoundingClientRect()
      const pointerX = clientX - rect.left - rect.width / 2
      const pointerY = clientY - rect.top - rect.height / 2
      const ratio = nextScale / current.scale
      applyView({
        scale: nextScale,
        x: pointerX - (pointerX - current.x) * ratio,
        y: pointerY - (pointerY - current.y) * ratio,
        rotation: current.rotation,
      })
    },
    [applyView]
  )

  const reset = useCallback(() => {
    applyView({ scale: 1, x: 0, y: 0, rotation: viewRef.current.rotation })
  }, [applyView])

  const rotate = useCallback(
    (degrees: number) => {
      const current = viewRef.current
      applyView({
        ...current,
        rotation: (current.rotation + degrees + 360) % 360,
      })
    },
    [applyView]
  )

  const restoreBodyStyle = () => {
    const drag = dragRef.current
    if (!drag) {
      return
    }
    document.body.style.cursor = drag.cursor
    document.body.style.userSelect = drag.userSelect
    dragRef.current = null
    setDragging(false)
  }

  useEffect(() => {
    const viewport = viewportRef.current
    if (!viewport) {
      return
    }
    const onWheel = (event: WheelEvent) => {
      event.preventDefault()
      zoomAt(event.clientX, event.clientY, Math.exp(-event.deltaY * 0.0015))
    }
    viewport.addEventListener('wheel', onWheel, { passive: false })
    return () => viewport.removeEventListener('wheel', onWheel)
  }, [zoomAt])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose()
      } else if (event.key === 'ArrowLeft' && onPrevious) {
        event.preventDefault()
        onPrevious()
      } else if (event.key === 'ArrowRight' && onNext) {
        event.preventDefault()
        onNext()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [onClose, onNext, onPrevious])

  useEffect(
    () => () => {
      const drag = dragRef.current
      if (drag) {
        document.body.style.cursor = drag.cursor
        document.body.style.userSelect = drag.userSelect
      }
    },
    []
  )

  const startDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) {
      return
    }
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startView: { ...viewRef.current },
      cursor: document.body.style.cursor,
      userSelect: document.body.style.userSelect,
      startedOnBackground: event.target === event.currentTarget,
      moved: false,
    }
    setDragging(true)
    document.body.style.cursor = 'grabbing'
    document.body.style.userSelect = 'none'
  }

  const moveDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) {
      return
    }
    const deltaX = event.clientX - drag.startX
    const deltaY = event.clientY - drag.startY
    if (Math.abs(deltaX) + Math.abs(deltaY) > 2) {
      drag.moved = true
    }
    applyView({
      scale: drag.startView.scale,
      x: drag.startView.x + deltaX,
      y: drag.startView.y + deltaY,
      rotation: drag.startView.rotation,
    })
  }

  const moveNavigationPointer = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'touch' || (!onPrevious && !onNext)) {
      return
    }
    const viewport = viewportRef.current
    if (!viewport) {
      return
    }
    const rect = viewport.getBoundingClientRect()
    const edge = previewNavigationEdge(event.clientX, rect.left, rect.width)
    setNavigationEdge(
      (edge === 'previous' && !onPrevious) || (edge === 'next' && !onNext) ? null : edge
    )
  }

  const finishDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) {
      return
    }
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
    const close = drag.startedOnBackground && !drag.moved
    restoreBodyStyle()
    if (close) {
      onClose()
    }
  }

  const cancelDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) {
      return
    }
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
    restoreBodyStyle()
  }

  return createPortal(
    <div className={styles.overlay} role="dialog" aria-modal="true" aria-label={title}>
      <div className={styles.header}>
        <div className={styles.heading}>
          <span className={styles.title}>{title}</span>
          {counter ? (
            <span className={styles.counter} aria-live="polite">
              {counter}
            </span>
          ) : null}
        </div>
        <div className={styles.actions}>
          {allowRotate ? (
            <>
              <IconButton
                size="m"
                tone="primary"
                icon={<IconRotateLeftOutline16 />}
                tooltip={t('previewRotateLeft')}
                onClick={() => rotate(-90)}
              />
              <IconButton
                size="m"
                tone="primary"
                icon={<IconRotateRightOutline16 />}
                tooltip={t('previewRotateRight')}
                onClick={() => rotate(90)}
              />
            </>
          ) : null}
          <button
            type="button"
            className={styles.zoomReset}
            title={t('previewResetZoom')}
            onClick={reset}
          >
            {Math.round(view.scale * 100)}%
          </button>
          <IconButton
            size="m"
            tone="primary"
            icon={<IconCloseOutline16 />}
            tooltip={t('close')}
            onClick={onClose}
          />
        </div>
      </div>
      <div
        ref={viewportRef}
        className={clsx(styles.viewport, dragging && styles.dragging)}
        onPointerDown={startDrag}
        onPointerMove={(event) => {
          moveNavigationPointer(event)
          moveDrag(event)
        }}
        onPointerUp={finishDrag}
        onPointerCancel={cancelDrag}
        onPointerLeave={() => setNavigationEdge(null)}
        onDoubleClick={reset}
        onDragStart={(event) => event.preventDefault()}
      >
        {onPrevious ? (
          <button
            type="button"
            className={clsx(
              styles.navigationButton,
              styles.navigationPrevious,
              navigationEdge === 'previous' && styles.navigationVisible
            )}
            aria-label={t('previewPreviousImage')}
            onPointerDown={(event) => event.stopPropagation()}
            onFocus={() => setNavigationEdge('previous')}
            onBlur={() => setNavigationEdge(null)}
            onClick={onPrevious}
          >
            <IconChevronLeftOutline14 />
          </button>
        ) : null}
        {onNext ? (
          <button
            type="button"
            className={clsx(
              styles.navigationButton,
              styles.navigationNext,
              navigationEdge === 'next' && styles.navigationVisible
            )}
            aria-label={t('previewNextImage')}
            onPointerDown={(event) => event.stopPropagation()}
            onFocus={() => setNavigationEdge('next')}
            onBlur={() => setNavigationEdge(null)}
            onClick={onNext}
          >
            <IconChevronRightOutline14 />
          </button>
        ) : null}
        <div
          ref={stageRef}
          className={styles.stage}
          style={{
            transform: `translate(calc(-50% + ${view.x}px), calc(-50% + ${view.y}px)) rotate(${view.rotation}deg) scale(${view.scale})`,
          }}
        >
          {children}
        </div>
      </div>
    </div>,
    document.body
  )
}
