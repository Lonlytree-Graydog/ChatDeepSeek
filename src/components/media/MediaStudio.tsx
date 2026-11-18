import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslate } from '../../i18n/index.js'
import {
  generateMedia,
  useMediaProviders,
  type MediaKind,
} from '../../services/api/media.js'
import {
  deleteGeneratedMedia,
  loadGeneratedMedia,
  saveGeneratedMedia,
  type GeneratedMedia,
} from '../../services/chat/db.js'
import { createId } from '../../utils/id.js'
import { Button } from '../base/Button.js'
import {
  IconAudioWaveOutline16,
  IconGalleryOutline16,
  IconImageOutline16,
  IconTrashOutline16,
} from '../base/icons.js'
import { IconButton } from '../base/IconButton.js'
import { Modal } from '../base/Modal.js'
import { Select } from '../base/Select.js'
import { openSettings } from '../settings/settingsDialogState.js'
import {
  closeMediaStudio,
  setComposerMode,
  setMediaModel,
  setMediaProvider,
  useMediaComposer,
} from './mediaState.js'
import styles from './Media.module.css'

type DisplayMedia = GeneratedMedia & { url: string }

const imageSizes = ['1024x1024', '1536x1024', '1024x1536', 'auto']
const audioVoices = [
  'alloy',
  'ash',
  'ballad',
  'coral',
  'echo',
  'fable',
  'nova',
  'onyx',
  'sage',
  'shimmer',
  'verse',
]

const downloadName = (media: GeneratedMedia) => {
  const extension = media.mimeType.includes('png')
    ? 'png'
    : media.mimeType.includes('jpeg')
      ? 'jpg'
      : media.mimeType.includes('webp')
        ? 'webp'
        : media.mimeType.includes('wav')
          ? 'wav'
          : 'mp3'
  return `chatdeepseek-${media.kind}-${media.createdAt}.${extension}`
}

export const MediaStudio = () => {
  const t = useTranslate()
  const open = useMediaComposer((state) => state.studioOpen)
  const request = useMediaComposer((state) => state.request)
  const providers = useMediaProviders((state) => state.providers)
  const [kind, setKind] = useState<MediaKind>('image')
  const [providerId, setProviderId] = useState('')
  const [model, setModel] = useState('')
  const [prompt, setPrompt] = useState('')
  const [size, setSize] = useState('1024x1024')
  const [voice, setVoice] = useState('alloy')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [gallery, setGallery] = useState<DisplayMedia[]>([])
  const objectUrls = useRef(new Set<string>())
  const generationLock = useRef(false)
  const activeController = useRef<AbortController | null>(null)
  const consumedRequest = useRef<string | null>(null)

  const available = useMemo(
    () => providers.filter((provider) => provider.kind === kind),
    [kind, providers]
  )
  const selectedProvider = available.find((provider) => provider.id === providerId)

  useEffect(() => {
    let cancelled = false
    void loadGeneratedMedia()
      .then((items) => {
        if (cancelled) {
          return
        }
        const next = items.map((item) => {
          const url = URL.createObjectURL(item.blob)
          objectUrls.current.add(url)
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
    }
  }, [t])

  useEffect(
    () => () => {
      for (const url of objectUrls.current) {
        URL.revokeObjectURL(url)
      }
    },
    []
  )

  useEffect(() => {
    if (!selectedProvider) {
      const first = available[0]
      setProviderId(first?.id ?? '')
      setModel(first?.models[0] ?? '')
      return
    }
    if (!selectedProvider.models.includes(model)) {
      setModel(selectedProvider.models[0] ?? '')
    }
  }, [available, model, selectedProvider])

  const generate = useCallback(
    async (input: {
      prompt: string
      kind: MediaKind
      providerId: string
      model: string
    }) => {
      if (generationLock.current) {
        return
      }
      const provider = providers.find((item) => item.id === input.providerId)
      if (!provider) {
        setError(t('mediaNoProviders'))
        return
      }
      if (!input.prompt.trim()) {
        setError(t('mediaPromptRequired'))
        return
      }
      generationLock.current = true
      const controller = new AbortController()
      activeController.current = controller
      setBusy(true)
      setError(null)
      try {
        const result = await generateMedia(
          {
            providerId: provider.id,
            model: input.model,
            kind: input.kind,
            prompt: input.prompt.trim(),
            ...(input.kind === 'image' ? { size } : { voice }),
          },
          controller.signal
        )
        const media: GeneratedMedia = {
          id: createId(),
          kind: input.kind,
          providerId: provider.id,
          providerName: result.providerName || provider.name,
          model: result.model || input.model,
          prompt: input.prompt.trim(),
          mimeType: result.blob.type || (input.kind === 'image' ? 'image/png' : 'audio/mpeg'),
          blob: result.blob,
          createdAt: Date.now(),
        }
        await saveGeneratedMedia(media)
        const url = URL.createObjectURL(media.blob)
        objectUrls.current.add(url)
        setGallery((items) => [{ ...media, url }, ...items])
      } catch (cause) {
        if (!controller.signal.aborted) {
          setError(cause instanceof Error ? cause.message : t('mediaGenerationFailed'))
        }
      } finally {
        if (activeController.current === controller) {
          activeController.current = null
        }
        generationLock.current = false
        setBusy(false)
      }
    },
    [providers, size, t, voice]
  )

  useEffect(() => {
    if (!open || !request || consumedRequest.current === request.id) {
      return
    }
    consumedRequest.current = request.id
    setKind(request.kind)
    setPrompt(request.prompt)
    setProviderId(request.providerId)
    setModel(request.model)
    setComposerMode(request.kind)
    setMediaProvider(request.providerId)
    setMediaModel(request.model)
    void generate(request)
  }, [generate, open, request])

  const close = () => {
    activeController.current?.abort()
    closeMediaStudio()
  }

  const remove = async (media: DisplayMedia) => {
    try {
      await deleteGeneratedMedia(media.id)
      URL.revokeObjectURL(media.url)
      objectUrls.current.delete(media.url)
      setGallery((items) => items.filter((item) => item.id !== media.id))
    } catch {
      setError(t('mediaDeleteFailed'))
    }
  }

  const generateCurrent = () =>
    void generate({
      prompt,
      kind,
      providerId: selectedProvider?.id ?? providerId,
      model: selectedProvider?.models.includes(model)
        ? model
        : (selectedProvider?.models[0] ?? ''),
    })

  return open ? (
    <Modal
      title={t('mediaStudio')}
      closable
      className={styles.studioDialog}
      mainClassName={styles.studioMain}
      onClose={close}
    >
      <div className={styles.composer}>
        <textarea
          className={styles.prompt}
          value={prompt}
          rows={3}
          placeholder={
            kind === 'image' ? t('mediaImageHint') : t('mediaAudioHint')
          }
          onChange={(event) => setPrompt(event.target.value)}
        />
        <div className={styles.controls}>
          <Select
            value={kind}
            ariaLabel={t('composerMode')}
            className={styles.controlSelect}
            options={[
              { value: 'image', label: t('composerImage') },
              { value: 'audio', label: t('composerAudio') },
            ]}
            onChange={(value) => {
              const nextKind = value as MediaKind
              setKind(nextKind)
              setComposerMode(nextKind)
              const first = providers.find((provider) => provider.kind === nextKind)
              setProviderId(first?.id ?? '')
              setModel(first?.models[0] ?? '')
              if (first) {
                setMediaProvider(first.id)
                setMediaModel(first.models[0] ?? '')
              }
            }}
          />
          <Select
            value={providerId}
            ariaLabel={t('mediaProviderLabel')}
            placeholder={t('mediaProviderLabel')}
            className={styles.controlSelect}
            disabled={available.length === 0}
            options={available.map((provider) => ({
              value: provider.id,
              label: provider.name,
            }))}
            onChange={(value) => {
              setProviderId(value)
              const provider = available.find((item) => item.id === value)
              setModel(provider?.models[0] ?? '')
              setMediaProvider(value)
              setMediaModel(provider?.models[0] ?? '')
            }}
          />
          <Select
            value={model}
            ariaLabel={t('mediaModelLabel')}
            placeholder={t('mediaModelLabel')}
            className={styles.controlSelect}
            disabled={!selectedProvider}
            options={
              selectedProvider?.models.map((item) => ({ value: item, label: item })) ?? []
            }
            onChange={(value) => {
              setModel(value)
              setMediaModel(value)
            }}
          />
          {kind === 'image' ? (
            <Select
              value={size}
              ariaLabel={t('mediaImageSize')}
              className={styles.controlSelect}
              options={imageSizes.map((item) => ({ value: item, label: item }))}
              onChange={setSize}
            />
          ) : (
            <Select
              value={voice}
              ariaLabel={t('mediaAudioVoice')}
              className={styles.controlSelect}
              options={audioVoices.map((item) => ({ value: item, label: item }))}
              onChange={setVoice}
            />
          )}
          <Button
            className={styles.generateButton}
            disabled={busy || !selectedProvider || !prompt.trim()}
            onClick={generateCurrent}
          >
            {busy ? t('mediaGenerating') : t('mediaGenerate')}
          </Button>
        </div>
        {available.length === 0 ? (
          <div className={styles.providerEmpty}>
            <span>{t('mediaNoProviders')}</span>
            <Button
              variant="outlined"
              size="s"
              onClick={() => openSettings('media')}
            >
              {t('mediaProviderAdd')}
            </Button>
          </div>
        ) : null}
        {error ? <div className={styles.error}>{error}</div> : null}
      </div>

      <div className={styles.libraryHeader}>
        <div>
          <div className={styles.libraryTitle}>{t('mediaLibrary')}</div>
          <div className={styles.libraryDescription}>{t('mediaHistoryDescription')}</div>
        </div>
        <span className={styles.libraryCount}>{gallery.length}</span>
      </div>
      {gallery.length === 0 ? (
        <div className={styles.empty}>
          <IconGalleryOutline16 />
          <span>{t('mediaNoResults')}</span>
        </div>
      ) : (
        <div className={styles.gallery}>
          {gallery.map((media) => (
            <article key={media.id} className={styles.mediaCard}>
              {media.kind === 'image' ? (
                <img src={media.url} alt={media.prompt} />
              ) : (
                <div className={styles.audioPreview}>
                  <IconAudioWaveOutline16 />
                  <audio controls preload="metadata" src={media.url} />
                </div>
              )}
              <div className={styles.mediaMeta}>
                <span className={styles.mediaKind}>
                  {media.kind === 'image' ? <IconImageOutline16 /> : <IconAudioWaveOutline16 />}
                  {media.providerName} · {media.model}
                </span>
                <span className={styles.mediaPrompt} title={media.prompt}>
                  {media.prompt}
                </span>
              </div>
              <div className={styles.mediaActions}>
                <a href={media.url} download={downloadName(media)}>
                  {t('mediaDownload')}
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
    </Modal>
  ) : null
}
