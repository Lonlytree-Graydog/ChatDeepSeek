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
} from '../base/icons.js'
import { IconButton } from '../base/IconButton.js'
import styles from './GeneratedMedia.module.css'

export const GeneratedMediaMessage = ({ media }: { media: GeneratedMediaPart }) => {
  const t = useTranslate()
  const [stored, setStored] = useState<GeneratedMedia | null>(null)
  const [url, setUrl] = useState<string | null>(null)
  const [preview, setPreview] = useState(false)

  useEffect(() => {
    if (media.status !== 'done' || !media.mediaId) {
      return
    }
    let cancelled = false
    void loadGeneratedMediaById(media.mediaId).then((value) => {
      if (!cancelled && value) {
        const nextUrl = URL.createObjectURL(value.blob)
        setStored(value)
        setUrl(nextUrl)
      }
    })
    return () => {
      cancelled = true
      setUrl((current) => {
        if (current) {
          URL.revokeObjectURL(current)
        }
        return null
      })
    }
  }, [media.mediaId, media.status])

  useEffect(() => {
    if (!preview) {
      return
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setPreview(false)
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [preview])

  if (media.status === 'generating') {
    return (
      <div className={styles.pending} role="status" aria-live="polite">
        <div className={styles.pendingArtwork} aria-hidden>
          {media.kind === 'image' ? <IconImageOutline16 /> : <IconAudioWaveOutline16 />}
        </div>
        <div>
          <div className={styles.pendingTitle}>{t('mediaGenerating')}</div>
          <div className={styles.meta}>
            {media.providerName} · {media.model}
          </div>
        </div>
      </div>
    )
  }

  if (media.status !== 'done' || !stored || !url) {
    return null
  }

  const fileName = `chatdeepseek-${stored.kind}-${stored.createdAt}.${mediaFileExtension(stored)}`

  return (
    <>
      <div className={styles.media}>
        {stored.kind === 'image' ? (
          <button
            type="button"
            className={styles.imageButton}
            aria-label={t('mediaEnlarge')}
            onClick={() => setPreview(true)}
          >
            <img src={url} alt={stored.prompt} />
            <span className={styles.enlargeHint}>{t('mediaEnlarge')}</span>
          </button>
        ) : (
          <div className={styles.audio}>
            <IconAudioWaveOutline16 />
            <audio controls preload="metadata" src={url} />
          </div>
        )}
        <div className={styles.footer}>
          <div className={styles.meta}>
            {stored.kind === 'image' ? <IconImageOutline16 /> : <IconAudioWaveOutline16 />}
            <span>
              {stored.providerName} · {stored.model}
              {stored.kind === 'audio' && stored.voice ? ` · ${stored.voice}` : ''}
            </span>
          </div>
          <a className={styles.download} href={url} download={fileName}>
            <IconDownloadOutline16 />
            {t('mediaDownload')}
          </a>
        </div>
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
                  setPreview(false)
                }
              }}
            >
              <IconButton
                className={styles.lightboxClose}
                size="xl"
                tone="primary"
                icon={<IconCloseOutline16 />}
                tooltip={t('close')}
                onClick={() => setPreview(false)}
              />
              <img src={url} alt={stored.prompt} />
            </div>,
            document.body
          )
        : null}
    </>
  )
}
