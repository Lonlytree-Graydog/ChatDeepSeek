import clsx from 'clsx'
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { useTranslate } from '../../i18n/index.js'
import { mediaFileExtension } from '../../services/api/media.js'
import {
  deleteGeneratedMedia,
  loadGeneratedMedia,
  type GeneratedMedia,
} from '../../services/chat/db.js'
import {
  IconAudioWaveOutline16,
  IconDownloadOutline16,
  IconImageOutline16,
  IconTrashOutline16,
  IconVideoOutline16,
} from '../base/icons.js'
import { IconButton } from '../base/IconButton.js'
import { Modal } from '../base/Modal.js'
import { ZoomablePreview } from '../base/ZoomablePreview.js'
import { adjacentMediaIndex } from '../base/previewNavigation.js'
import { closeMediaLibrary, useMediaComposer } from './mediaState.js'
import { useSettings } from '../../services/settings.js'
import styles from './Media.module.css'
import {
  groupMediaLibrary,
  mediaLibraryKinds,
  type MediaLibraryKind,
} from './mediaLibraryGroups.js'

type DisplayMedia = GeneratedMedia & { url: string }

const LIBRARY_SECTIONS = [
  {
    kind: 'video',
    labelKey: 'mediaKindVideo',
    emptyKey: 'mediaNoVideos',
    SectionIcon: IconVideoOutline16,
    galleryClass: styles.galleryVideo,
  },
  {
    kind: 'image',
    labelKey: 'mediaKindImage',
    emptyKey: 'mediaNoImages',
    SectionIcon: IconImageOutline16,
    galleryClass: styles.galleryImage,
  },
  {
    kind: 'audio',
    labelKey: 'mediaKindAudio',
    emptyKey: 'mediaNoAudios',
    SectionIcon: IconAudioWaveOutline16,
    galleryClass: styles.galleryAudio,
  },
] as const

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
  const [activeKind, setActiveKind] = useState<MediaLibraryKind>('video')
  const objectUrls = useRef(new Set<string>())
  const tabId = useId()
  const groupedGallery = useMemo(() => groupMediaLibrary(gallery), [gallery])
  const activeTab =
    LIBRARY_SECTIONS.find((section) => section.kind === activeKind) ?? LIBRARY_SECTIONS[0]
  const activeItems = groupedGallery[activeKind]
  const previewIndex = preview ? activeItems.findIndex((media) => media.id === preview.id) : -1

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

  const selectTab = (kind: MediaLibraryKind) => {
    setActiveKind(kind)
    requestAnimationFrame(() => document.getElementById(`${tabId}-${kind}-tab`)?.focus())
  }

  const navigatePreview = (direction: -1 | 1) => {
    const index =
      previewIndex === -1 ? -1 : adjacentMediaIndex(activeItems.length, previewIndex, direction)
    if (index !== -1) {
      setPreview(activeItems[index])
    }
  }

  const onTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, kind: MediaLibraryKind) => {
    const currentIndex = mediaLibraryKinds.indexOf(kind)
    let nextIndex: number | null = null
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      nextIndex = (currentIndex + 1) % mediaLibraryKinds.length
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      nextIndex = (currentIndex - 1 + mediaLibraryKinds.length) % mediaLibraryKinds.length
    } else if (event.key === 'Home') {
      nextIndex = 0
    } else if (event.key === 'End') {
      nextIndex = mediaLibraryKinds.length - 1
    }
    if (nextIndex === null) {
      return
    }
    event.preventDefault()
    selectTab(mediaLibraryKinds[nextIndex])
  }

  return open ? (
    <Modal
      title={
        <div className={styles.libraryTitle}>
          <span>{t('mediaLibrary')}</span>
          <span
            className={styles.libraryCount}
            aria-label={t('mediaLibraryCount', { count: gallery.length })}
          >
            {gallery.length}
          </span>
        </div>
      }
      closable
      className={styles.studioDialog}
      mainClassName={styles.studioMain}
      onClose={close}
    >
      <div role="tablist" className={styles.libraryTabs} aria-label={t('mediaLibraryTypes')}>
        {LIBRARY_SECTIONS.map(({ kind, labelKey, SectionIcon }) => {
          const selected = activeKind === kind
          const count = groupedGallery[kind].length
          return (
            <button
              key={kind}
              id={`${tabId}-${kind}-tab`}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls={`${tabId}-panel`}
              tabIndex={selected ? 0 : -1}
              className={clsx(styles.libraryTab, selected && styles.libraryTabActive)}
              onClick={() => setActiveKind(kind)}
              onKeyDown={(event) => onTabKeyDown(event, kind)}
            >
              <span className={styles.libraryTabLabel}>
                <SectionIcon />
                <span>{t(labelKey)}</span>
              </span>
              <span
                className={styles.libraryTabCount}
                aria-label={t('mediaLibraryCount', { count })}
              >
                {count}
              </span>
            </button>
          )
        })}
      </div>
      <div className={styles.libraryHeader}>
        <div className={styles.libraryDescription}>{t('mediaHistoryDescription')}</div>
      </div>
      {error ? <div className={styles.error}>{error}</div> : null}
      <div
        key={activeKind}
        id={`${tabId}-panel`}
        role="tabpanel"
        aria-labelledby={`${tabId}-${activeKind}-tab`}
        className={styles.libraryPanel}
      >
        {activeItems.length === 0 ? (
          <div className={styles.libraryEmpty}>
            <activeTab.SectionIcon />
            <span>{t(activeTab.emptyKey)}</span>
          </div>
        ) : (
          <div
            className={clsx(
              styles.gallery,
              activeTab.galleryClass,
              labelsExpanded && styles.galleryExpanded
            )}
          >
            {activeItems.map((media) => (
              <article
                key={media.id}
                className={clsx(
                  styles.mediaCard,
                  media.kind === 'audio' && styles.mediaCardAudio,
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
      </div>
      {preview ? (
        <ZoomablePreview
          title={t('mediaPreview')}
          contentKey={preview.id}
          counter={
            activeItems.length > 1
              ? t('previewImagePosition', {
                  current: previewIndex + 1,
                  total: activeItems.length,
                })
              : undefined
          }
          onClose={() => setPreview(null)}
          onPrevious={activeItems.length > 1 ? () => navigatePreview(-1) : undefined}
          onNext={activeItems.length > 1 ? () => navigatePreview(1) : undefined}
          allowRotate
        >
          <img src={preview.url} alt={preview.prompt} />
        </ZoomablePreview>
      ) : null}
    </Modal>
  ) : null
}
