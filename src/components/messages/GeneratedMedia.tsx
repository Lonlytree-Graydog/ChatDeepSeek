import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslate } from '../../i18n/index.js'
import { mediaFileExtension } from '../../services/api/media.js'
import { loadGeneratedMediaById, type GeneratedMedia } from '../../services/chat/db.js'
import type { GeneratedMediaPart } from '../../services/chat/types.js'
import {
  IconAudioWaveOutline16,
  IconCloseOutline16,
  IconDownloadOutline16,
  IconImageOutline16,
  IconVideoOutline16,
} from '../base/icons.js'
import { IconButton } from '../base/IconButton.js'
import styles from './GeneratedMedia.module.css'

export const GeneratedMediaMessage = ({ media }: { media: GeneratedMediaPart }) => {
  const t = useTranslate()
  const [items, setItems] = useState<{ stored: GeneratedMedia; url: string }[]>([])
  const [preview, setPreview] = useState<{ stored: GeneratedMedia; url: string } | null>(null)
  const mediaIds =
    media.mediaIds && media.mediaIds.length > 0
      ? media.mediaIds
      : media.mediaId
        ? [media.mediaId]
        : []
  const mediaIdsKey = mediaIds.join(',')

  useEffect(() => {
    if (media.status !== 'done' || !mediaIdsKey) {
      return
    }
    let cancelled = false
    const urls: string[] = []
    void Promise.all(mediaIdsKey.split(',').map((id) => loadGeneratedMediaById(id))).then(
      (values) => {
        if (cancelled) {
          return
        }
        const next = values.flatMap((value) => {
          if (!value) {
            return []
          }
          const url = URL.createObjectURL(value.blob)
          urls.push(url)
          return [{ stored: value, url }]
        })
        setItems(next)
      }
    )
    return () => {
      cancelled = true
      for (const url of urls) {
        URL.revokeObjectURL(url)
      }
      setItems([])
    }
  }, [media.status, mediaIdsKey])

  useEffect(() => {
    if (!preview) {
      return
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
      setPreview(null)
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [preview])

  if (media.status === 'generating') {
    return (
      <div className={styles.pending} role="status" aria-live="polite">
        <div className={styles.pendingArtwork} aria-hidden>
          {media.kind === 'image' ? (
            <IconImageOutline16 />
          ) : media.kind === 'video' ? (
            <IconVideoOutline16 />
          ) : (
            <IconAudioWaveOutline16 />
          )}
        </div>
        <div>
          <div className={styles.pendingTitle}>
            {media.kind === 'image' && (media.requestedCount ?? 1) > 1
              ? t('mediaGeneratingCount', { count: media.requestedCount ?? 1 })
              : media.kind === 'video' && (media.requestedCount ?? 1) > 1
                ? t('mediaGeneratingVideos', { count: media.requestedCount ?? 1 })
              : t('mediaGenerating')}
          </div>
          <div className={styles.meta}>
            {media.providerName} · {media.model}
          </div>
        </div>
      </div>
    )
  }

  if (media.status !== 'done' || items.length === 0) {
    return null
  }

  const audioItem = items[0]
  const imageItems = items.filter((item) => item.stored.kind === 'image')
  const videoItems = items.filter((item) => item.stored.kind === 'video')
  const first = items[0].stored
  const fileName = (stored: GeneratedMedia) =>
    `chatdeepseek-${stored.kind}-${stored.createdAt}.${mediaFileExtension(stored)}`

  return (
    <>
      <div
        className={
          (media.kind === 'image' || media.kind === 'video') && items.length > 1
            ? styles.multiMedia
            : styles.media
        }
      >
        {media.kind === 'image' ? (
          <div className={items.length > 1 ? styles.imageGrid : styles.singleImage}>
            {imageItems.map((item) => (
              <div key={item.stored.id} className={styles.imageItem}>
                <button
                  type="button"
                  className={styles.imageButton}
                  aria-label={t('mediaEnlarge')}
                  onClick={() => setPreview(item)}
                >
                  <img src={item.url} alt={item.stored.prompt} />
                  <span className={styles.enlargeHint}>{t('mediaEnlarge')}</span>
                </button>
                <a
                  className={styles.itemDownload}
                  href={item.url}
                  download={fileName(item.stored)}
                >
                  <IconDownloadOutline16 />
                  {t('mediaDownload')}
                </a>
              </div>
            ))}
          </div>
        ) : media.kind === 'video' ? (
          <div className={videoItems.length > 1 ? styles.videoGrid : styles.singleVideo}>
            {videoItems.map((item) => (
              <div key={item.stored.id} className={styles.videoItem}>
                <video
                  controls
                  preload="metadata"
                  src={item.url}
                  aria-label={item.stored.prompt}
                />
                <a
                  className={styles.itemDownload}
                  href={item.url}
                  download={fileName(item.stored)}
                >
                  <IconDownloadOutline16 />
                  {t('mediaDownload')}
                </a>
              </div>
            ))}
          </div>
        ) : (
          <div className={styles.audio}>
            <IconAudioWaveOutline16 />
            <audio controls preload="metadata" src={audioItem.url} />
          </div>
        )}
        <div className={styles.footer}>
          <div className={styles.meta}>
            {first.kind === 'image' ? (
              <IconImageOutline16 />
            ) : first.kind === 'video' ? (
              <IconVideoOutline16 />
            ) : (
              <IconAudioWaveOutline16 />
            )}
            <span>
              {first.providerName} · {first.model}
              {first.kind === 'audio' && first.voice ? ` · ${first.voice}` : ''}
            </span>
          </div>
          {media.kind === 'audio' ? (
            <a
              className={styles.download}
              href={audioItem.url}
              download={fileName(audioItem.stored)}
            >
              <IconDownloadOutline16 />
              {t('mediaDownload')}
            </a>
          ) : null}
        </div>
        {media.failureCount ? (
          <div className={styles.partialError}>
            {t('mediaPartialFailure', {
              count: media.failureCount,
              total: media.requestedCount ?? items.length + media.failureCount,
              message: media.failureMessage ?? '',
            })}
          </div>
        ) : null}
      </div>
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
              <img src={preview.url} alt={preview.stored.prompt} />
            </div>,
            document.body
          )
        : null}
    </>
  )
}
