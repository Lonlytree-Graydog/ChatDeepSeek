import clsx from 'clsx'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslate } from '../../i18n/index.js'
import { mediaFileExtension } from '../../services/api/media.js'
import {
  deleteGeneratedMedia,
  loadGeneratedMedia,
  type GeneratedMedia,
} from '../../services/chat/db.js'
import {
  IconAudioWaveOutline16,
  IconCloseOutline16,
  IconDownloadOutline16,
  IconGalleryOutline16,
  IconImageOutline16,
  IconTrashOutline16,
  IconVideoOutline16,
} from '../base/icons.js'
import { IconButton } from '../base/IconButton.js'
import { Modal } from '../base/Modal.js'
import { closeMediaLibrary, useMediaComposer } from './mediaState.js'
import { useSettings } from '../../services/settings.js'
import styles from './Media.module.css'

type DisplayMedia = GeneratedMedia & { url: string }

const downloadName = (media: GeneratedMedia) => {
  return `chatdeepseek-${media.kind}-${media.createdAt}.${mediaFileExtension(media)}`
}

export const MediaLibrary = () => {
  const t = useTranslate()
  const open = useMediaComposer((state) => state.libraryOpen)
  const labelsExpanded = useSettings((state) => state.mediaLabelsExpanded)
  const [gallery, setGallery] = useState<DisplayMedia[]>([])
  const [error, setError] = useState<string | null>(null)
  const [preview, setPreview] = useState<DisplayMedia | null>(null)
  const objectUrls = useRef(new Set<string>())

  useEffect(() => {
    if (!open) {
      setGallery([])
      return
    }
    let cancelled = false
    const urls = new Set<string>()
    const trackedUrls = objectUrls.current
    setError(null)
    void loadGeneratedMedia()
      .then((items) => {
        if (cancelled) {
          return
        }
        const next = items.map((item) => {
          const url = URL.createObjectURL(item.blob)
          urls.add(url)
          trackedUrls.add(url)
          return { ...item, url }
        })
        setGallery(next)
      })
      .catch(() => {
        if (!cancelled) {
          setError(t('mediaGenerationFailed'))
        }
      })
    return () => {
      cancelled = true
      for (const url of urls) {
        URL.revokeObjectURL(url)
        trackedUrls.delete(url)
      }
    }
  }, [open, t])

  useEffect(
    () => () => {
      for (const url of objectUrls.current) {
        URL.revokeObjectURL(url)
      }
    },
    []
  )

  useEffect(() => {
    if (!preview) {
      return
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopImmediatePropagation()
        setPreview(null)
      }
    }
    document.addEventListener('keydown', onKeyDown, true)
    return () => document.removeEventListener('keydown', onKeyDown, true)
  }, [preview])

  const close = () => {
    setPreview(null)
    closeMediaLibrary()
  }

  const remove = async (media: DisplayMedia) => {
    try {
      await deleteGeneratedMedia(media.id)
      URL.revokeObjectURL(media.url)
      objectUrls.current.delete(media.url)
      setGallery((items) => items.filter((item) => item.id !== media.id))
      setPreview((current) => (current?.id === media.id ? null : current))
    } catch {
      setError(t('mediaDeleteFailed'))
    }
  }

  return open ? (
    <Modal
      title={t('mediaLibrary')}
      closable
      className={styles.studioDialog}
      mainClassName={styles.studioMain}
      onClose={close}
    >
      <div className={styles.libraryHeader}>
        <div>
          <div className={styles.libraryDescription}>{t('mediaHistoryDescription')}</div>
        </div>
        <span className={styles.libraryCount}>{gallery.length}</span>
      </div>
      {error ? <div className={styles.error}>{error}</div> : null}
      {gallery.length === 0 ? (
        <div className={styles.empty}>
          <IconGalleryOutline16 />
          <span>{t('mediaNoResults')}</span>
        </div>
      ) : (
        <div className={clsx(styles.gallery, labelsExpanded && styles.galleryExpanded)}>
          {gallery.map((media) => (
            <article
              key={media.id}
              className={clsx(
                styles.mediaCard,
                media.kind === 'video' && styles.mediaCardVideo,
                !labelsExpanded && styles.mediaCardCompact
              )}
            >
              {media.kind === 'image' ? (
                <button
                  type="button"
                  className={styles.libraryImageButton}
                  aria-label={t('mediaEnlarge')}
                  onClick={() => setPreview(media)}
                >
                  <img src={media.url} alt={media.prompt} />
                </button>
              ) : media.kind === 'video' ? (
                <div className={styles.videoPreview}>
                  <video controls preload="metadata" src={media.url} aria-label={media.prompt} />
                </div>
              ) : (
                <div className={styles.audioPreview}>
                  <IconAudioWaveOutline16 />
                  <audio controls preload="metadata" src={media.url} />
                </div>
              )}
              {labelsExpanded ? (
                <div className={styles.mediaMeta}>
                  <span className={styles.mediaKind}>
                    {media.kind === 'image' ? (
                      <IconImageOutline16 />
                    ) : media.kind === 'video' ? (
                      <IconVideoOutline16 />
                    ) : (
                      <IconAudioWaveOutline16 />
                    )}
                    {media.providerName} · {media.model}
                    {media.kind === 'audio' && media.voice ? ` · ${media.voice}` : ''}
                  </span>
                  <span className={styles.mediaPrompt} title={media.prompt}>
                    {media.prompt}
                  </span>
                </div>
              ) : null}
              <div className={styles.mediaActions}>
                <a href={media.url} download={downloadName(media)}>
                  <IconDownloadOutline16 />
                  <span>{t('mediaDownload')}</span>
                </a>
                <IconButton
                  icon={<IconTrashOutline16 />}
                  tooltip={t('mediaDelete')}
                  onClick={() => void remove(media)}
                />
              </div>
            </article>
          ))}
        </div>
      )}
      {preview
        ? createPortal(
            <div
              className={styles.lightbox}
              role="dialog"
              aria-modal="true"
              aria-label={t('mediaPreview')}
              onMouseDown={(event) => {
                if (event.target === event.currentTarget) {
                  setPreview(null)
                }
              }}
            >
              <IconButton
                className={styles.lightboxClose}
                size="xl"
                tone="primary"
                icon={<IconCloseOutline16 />}
                tooltip={t('close')}
                onClick={() => setPreview(null)}
              />
              <img src={preview.url} alt={preview.prompt} />
            </div>,
            document.body
          )
        : null}
    </Modal>
  ) : null
}
