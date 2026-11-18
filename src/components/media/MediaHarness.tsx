import { useEffect, useMemo } from 'react'
import { useTranslate } from '../../i18n/index.js'
import { loadMediaProviders, useMediaProviders } from '../../services/api/media.js'
import { openSettings } from '../settings/settingsDialogState.js'
import { Select } from '../base/Select.js'
import {
  IconAudioWaveOutline16,
  IconGalleryOutline16,
  IconImageOutline16,
  IconThinkOutline16,
  IconVideoOutline16,
} from '../base/icons.js'
import {
  openMediaLibrary,
  setComposerMode,
  setMediaCount,
  setMediaImageSize,
  setMediaModel,
  setMediaProvider,
  setMediaVideoSize,
  setMediaVoice,
  useMediaComposer,
  type ComposerMode,
} from './mediaState.js'
import styles from './Media.module.css'

const CONFIGURE_VALUE = '__configure__'

export const MediaHarness = () => {
  const t = useTranslate()
  const mode = useMediaComposer((state) => state.mode)
  const providerId = useMediaComposer((state) => state.providerId)
  const model = useMediaComposer((state) => state.model)
  const voice = useMediaComposer((state) => state.voice)
  const mediaCount = useMediaComposer((state) => state.mediaCount)
  const imageSize = useMediaComposer((state) => state.imageSize)
  const videoSize = useMediaComposer((state) => state.videoSize)
  const providers = useMediaProviders((state) => state.providers)
  const loaded = useMediaProviders((state) => state.loaded)
  const available = useMemo(
    () => providers.filter((provider) => mode !== 'chat' && provider.kind === mode),
    [mode, providers]
  )
  const selectedProvider = available.find((provider) => provider.id === providerId)
  const selectedSize =
    mode === 'image'
      ? imageSize || selectedProvider?.imageSize || '1024x1024'
      : mode === 'video'
        ? videoSize || selectedProvider?.videoSize || '1280x720'
        : ''
  const resolutionOptions = useMemo(() => {
    const defaults =
      mode === 'image'
        ? ['1024x1024', '1024x1536', '1536x1024']
        : ['1280x720', '720x1280', '1792x1024', '1024x1792']
    const providerDefault = mode === 'image' ? selectedProvider?.imageSize : selectedProvider?.videoSize
    return [...new Set([providerDefault, ...defaults].filter(Boolean) as string[])]
  }, [mode, selectedProvider])

  useEffect(() => {
    if (!loaded) {
      void loadMediaProviders().catch(() => {})
    }
  }, [loaded])

  useEffect(() => {
    if (mode === 'chat') {
      return
    }
    if (!selectedProvider) {
      const first = available[0]
      setMediaProvider(first?.id ?? '')
      setMediaModel(first?.models[0] ?? '')
      if (mode === 'audio') {
        setMediaVoice(first?.defaultVoice ?? '')
      }
      return
    }
    if (!selectedProvider.models.includes(model)) {
      setMediaModel(selectedProvider.models[0] ?? '')
    }
    if (
      mode === 'audio' &&
      selectedProvider.voices.length > 0 &&
      !selectedProvider.voices.includes(voice)
    ) {
      setMediaVoice(selectedProvider.defaultVoice)
    }
  }, [available, mode, model, selectedProvider, voice])

  useEffect(() => {
    if (!selectedProvider) {
      return
    }
    if (mode === 'image' && imageSize && !resolutionOptions.includes(imageSize)) {
      setMediaImageSize(selectedProvider.imageSize)
    }
    if (mode === 'video' && videoSize && !resolutionOptions.includes(videoSize)) {
      setMediaVideoSize(selectedProvider.videoSize)
    }
  }, [imageSize, mode, resolutionOptions, selectedProvider, videoSize])

  const modeIcon =
    mode === 'image' ? (
      <IconImageOutline16 />
    ) : mode === 'video' ? (
      <IconVideoOutline16 />
    ) : mode === 'audio' ? (
      <IconAudioWaveOutline16 />
    ) : (
      <IconThinkOutline16 />
    )

  return (
    <div className={styles.harness}>
      <span className={styles.modeIcon} aria-hidden>
        {modeIcon}
      </span>
      <Select
        value={mode}
        ariaLabel={t('composerMode')}
        className={styles.modeSelect}
        options={[
          { value: 'chat', label: t('composerChat') },
          { value: 'image', label: t('composerImage') },
          { value: 'audio', label: t('composerAudio') },
          { value: 'video', label: t('composerVideo') },
        ]}
        onChange={(value) => setComposerMode(value as ComposerMode)}
      />
      {mode !== 'chat' ? (
        <>
          <span className={styles.divider} aria-hidden />
          <Select
            value={selectedProvider?.id ?? ''}
            ariaLabel={t('mediaProviderLabel')}
            placeholder={t('mediaProviderLabel')}
            className={styles.providerSelect}
            options={[
              ...available.map((provider) => ({ value: provider.id, label: provider.name })),
              ...(available.length === 0
                ? [{ value: CONFIGURE_VALUE, label: t('configureMediaProviders') }]
                : []),
            ]}
            onChange={(value) => {
              if (value === CONFIGURE_VALUE) {
                openSettings('chat')
                return
              }
              const provider = available.find((item) => item.id === value)
              setMediaProvider(value)
              setMediaModel(provider?.models[0] ?? '')
              if (mode === 'audio') {
                setMediaVoice(provider?.defaultVoice ?? '')
              } else if (mode === 'image') {
                setMediaImageSize(provider?.imageSize ?? '')
              } else if (mode === 'video') {
                setMediaVideoSize(provider?.videoSize ?? '')
              }
            }}
          />
          <Select
            value={model}
            ariaLabel={t('mediaModelLabel')}
            placeholder={t('mediaModelLabel')}
            className={styles.modelSelect}
            disabled={!selectedProvider}
            options={
              selectedProvider?.models.map((item) => ({ value: item, label: item })) ?? []
            }
            onChange={setMediaModel}
          />
          {(mode === 'image' || mode === 'video') && selectedProvider ? (
            <Select
              value={selectedSize}
              ariaLabel={t('mediaResolution')}
              placeholder={t('mediaResolution')}
              className={styles.modelSelect}
              options={resolutionOptions.map((size) => ({ value: size, label: size }))}
              onChange={mode === 'image' ? setMediaImageSize : setMediaVideoSize}
            />
          ) : null}
          {mode === 'audio' && selectedProvider ? (
            <Select
              value={
                selectedProvider.voices.includes(voice)
                  ? voice
                  : selectedProvider.defaultVoice
              }
              ariaLabel={t('mediaAudioVoice')}
              placeholder={t('mediaAudioVoice')}
              className={styles.modelSelect}
              options={selectedProvider.voices.map((item) => ({
                value: item,
                label: item,
              }))}
              onChange={setMediaVoice}
            />
          ) : null}
          {mode === 'image' || mode === 'video' ? (
            <Select
              value={String(mediaCount)}
              ariaLabel={t(mode === 'image' ? 'mediaImageCount' : 'mediaVideoCount')}
              className={styles.modelSelect}
              options={[1, 2, 3, 4].map((count) => ({
                value: String(count),
                label: t(
                  mode === 'image' ? 'mediaImageCountOption' : 'mediaVideoCountOption',
                  { count }
                ),
              }))}
              onChange={(value) => setMediaCount(Number(value))}
            />
          ) : null}
        </>
      ) : null}
      <button
        type="button"
        className={styles.libraryButton}
        aria-label={t('mediaOpenLibrary')}
        onClick={openMediaLibrary}
      >
        <IconGalleryOutline16 />
        <span>{t('mediaLibrary')}</span>
      </button>
    </div>
  )
}
