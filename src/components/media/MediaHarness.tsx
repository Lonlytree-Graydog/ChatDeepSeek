import { useEffect, useMemo, useState } from 'react'
import { useTranslate } from '../../i18n/index.js'
import { loadMediaProviders, useMediaProviders } from '../../services/api/media.js'
import { openSettings } from '../settings/settingsDialogState.js'
import { Button } from '../base/Button.js'
import { IconButton } from '../base/IconButton.js'
import { Modal } from '../base/Modal.js'
import { Select } from '../base/Select.js'
import { COMFYUI_PROVIDER_ID, loadComfyUIConfig, useComfyUI } from '../../services/api/comfyui.js'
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
  toggleMediaControls,
  useMediaComposer,
} from './mediaState.js'
import type { ComposerMode } from './mediaModes.js'
import styles from './Media.module.css'

const CONFIGURE_VALUE = '__configure__'
const CUSTOM_RESOLUTION_VALUE = '__custom__'

export const MediaHarness = () => {
  const t = useTranslate()
  const mode = useMediaComposer((state) => state.mode)
  const providerId = useMediaComposer((state) => state.providerId)
  const model = useMediaComposer((state) => state.model)
  const voice = useMediaComposer((state) => state.voice)
  const mediaCount = useMediaComposer((state) => state.mediaCount)
  const imageSize = useMediaComposer((state) => state.imageSize)
  const videoSize = useMediaComposer((state) => state.videoSize)
  const controlsCollapsed = useMediaComposer((state) => state.controlsCollapsed)
  const [customOpen, setCustomOpen] = useState(false)
  const [customWidth, setCustomWidth] = useState('')
  const [customHeight, setCustomHeight] = useState('')
  const providers = useMediaProviders((state) => state.providers)
  const loaded = useMediaProviders((state) => state.loaded)
  const comfyLoaded = useComfyUI((state) => state.loaded)
  const comfyWorkflows = useComfyUI((state) => state.workflows)
  const available = useMemo(
    () => providers.filter((provider) => mode !== 'chat' && provider.kind === mode),
    [mode, providers]
  )
  const selectedProvider = available.find((provider) => provider.id === providerId)
  const comfySelected = mode === 'image' && providerId === COMFYUI_PROVIDER_ID
  const selectedWorkflow = comfyWorkflows.find((workflow) => workflow.id === model)
  const selectedSize =
    mode === 'image'
      ? imageSize || selectedProvider?.imageSize || '1024x1024'
      : mode === 'video'
        ? videoSize || selectedProvider?.videoSize || '1280x720'
        : ''
  const currentResolution = mode === 'image' ? imageSize : mode === 'video' ? videoSize : ''
  const resolutionOptions = useMemo(() => {
    const defaults =
      mode === 'image'
        ? ['1024x1024', '1024x1536', '1536x1024']
        : ['1280x720', '720x1280', '1792x1024', '1024x1792']
    const providerDefault =
      mode === 'image' ? selectedProvider?.imageSize : selectedProvider?.videoSize
    const values = [providerDefault, ...defaults, currentResolution].filter(
      (size): size is string => typeof size === 'string' && /^\d+x\d+$/.test(size)
    )
    return [...new Set(values)]
  }, [currentResolution, mode, selectedProvider])
  const width = Number(customWidth)
  const height = Number(customHeight)
  const customResolutionValid =
    Number.isInteger(width) &&
    Number.isInteger(height) &&
    width >= 16 &&
    width <= 16384 &&
    height >= 16 &&
    height <= 16384

  const openCustomResolution = () => {
    const [savedWidth, savedHeight] = selectedSize.split('x')
    setCustomWidth(savedWidth || (mode === 'image' ? '1024' : '1280'))
    setCustomHeight(savedHeight || (mode === 'image' ? '1024' : '720'))
    setCustomOpen(true)
  }

  const saveCustomResolution = () => {
    const value = `${width}x${height}`
    if (mode === 'image') {
      setMediaImageSize(value)
    } else if (mode === 'video') {
      setMediaVideoSize(value)
    }
    setCustomOpen(false)
  }

  useEffect(() => {
    if (!loaded) {
      void loadMediaProviders().catch(() => {})
    }
  }, [loaded])

  useEffect(() => {
    if (!comfyLoaded) {
      void loadComfyUIConfig().catch(() => {})
    }
  }, [comfyLoaded])

  useEffect(() => {
    if (mode === 'chat') {
      return
    }
    if (comfySelected) {
      if (!selectedWorkflow) {
        setMediaModel(comfyWorkflows[0]?.id ?? '')
      }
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
  }, [
    available,
    comfySelected,
    comfyWorkflows,
    mode,
    model,
    selectedProvider,
    selectedWorkflow,
    voice,
  ])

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

  if (controlsCollapsed) {
    return null
  }

  return (
    <div className={styles.harness}>
      <button
        type="button"
        className={styles.modeToggle}
        aria-label={t('mediaControlsCollapse')}
        aria-expanded="true"
        onClick={toggleMediaControls}
      >
        {modeIcon}
      </button>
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
            value={comfySelected ? COMFYUI_PROVIDER_ID : (selectedProvider?.id ?? '')}
            ariaLabel={t('mediaProviderLabel')}
            placeholder={t('mediaProviderLabel')}
            className={styles.providerSelect}
            options={[
              ...available.map((provider) => ({ value: provider.id, label: provider.name })),
              ...(mode === 'image'
                ? [{ value: COMFYUI_PROVIDER_ID, label: t('mediaProviderComfyUILabel') }]
                : []),
              ...(available.length === 0
                ? [{ value: CONFIGURE_VALUE, label: t('configureMediaProviders') }]
                : []),
            ]}
            onChange={(value) => {
              if (value === CONFIGURE_VALUE) {
                openSettings('chat', 'media')
                return
              }
              if (value === COMFYUI_PROVIDER_ID) {
                setMediaProvider(COMFYUI_PROVIDER_ID)
                setMediaModel(comfyWorkflows[0]?.id ?? '')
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
            value={comfySelected ? (selectedWorkflow?.id ?? '') : model}
            ariaLabel={t(comfySelected ? 'mediaWorkflowLabel' : 'mediaModelLabel')}
            placeholder={t(comfySelected ? 'mediaWorkflowLabel' : 'mediaModelLabel')}
            className={styles.modelSelect}
            disabled={!selectedProvider && !comfySelected}
            options={
              comfySelected
                ? [
                    ...comfyWorkflows.map((workflow) => ({
                      value: workflow.id,
                      label: workflow.name,
                    })),
                    ...(comfyWorkflows.length === 0
                      ? [{ value: CONFIGURE_VALUE, label: t('mediaComfyUIConfigureWorkflow') }]
                      : []),
                  ]
                : (selectedProvider?.models.map((item) => ({ value: item, label: item })) ?? [])
            }
            onChange={(value) => {
              if (value === CONFIGURE_VALUE) {
                openSettings('chat', 'media')
                return
              }
              setMediaModel(value)
            }}
          />
          {(mode === 'image' || mode === 'video') && selectedProvider ? (
            <Select
              value={selectedSize}
              ariaLabel={t('mediaResolution')}
              placeholder={t('mediaResolution')}
              className={styles.modelSelect}
              options={[
                ...resolutionOptions.map((size) => ({ value: size, label: size })),
                { value: CUSTOM_RESOLUTION_VALUE, label: t('mediaResolutionCustom') },
              ]}
              onChange={(value) => {
                if (value === CUSTOM_RESOLUTION_VALUE) {
                  openCustomResolution()
                } else if (mode === 'image') {
                  setMediaImageSize(value)
                } else {
                  setMediaVideoSize(value)
                }
              }}
            />
          ) : null}
          {mode === 'audio' && selectedProvider ? (
            <Select
              value={
                selectedProvider.voices.includes(voice) ? voice : selectedProvider.defaultVoice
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
          {!comfySelected && (mode === 'image' || mode === 'video') ? (
            <Select
              value={String(mediaCount)}
              ariaLabel={t(mode === 'image' ? 'mediaImageCount' : 'mediaVideoCount')}
              className={styles.modelSelect}
              options={[1, 2, 3, 4].map((count) => ({
                value: String(count),
                label: t(mode === 'image' ? 'mediaImageCountOption' : 'mediaVideoCountOption', {
                  count,
                }),
              }))}
              onChange={(value) => setMediaCount(Number(value))}
            />
          ) : null}
        </>
      ) : null}
      <IconButton
        size="m"
        className={styles.libraryButton}
        icon={<IconGalleryOutline16 />}
        tooltip={t('mediaOpenLibrary')}
        onClick={openMediaLibrary}
      />
      {customOpen ? (
        <Modal
          title={t('mediaResolutionCustomTitle')}
          closable
          onClose={() => setCustomOpen(false)}
          footer={
            <>
              <Button variant="outlined" onClick={() => setCustomOpen(false)}>
                {t('cancel')}
              </Button>
              <Button disabled={!customResolutionValid} onClick={saveCustomResolution}>
                {t('save')}
              </Button>
            </>
          }
        >
          <div className={styles.resolutionForm}>
            <div className={styles.resolutionFields}>
              <label>
                <span>{t('mediaResolutionWidth')}</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={16}
                  max={16384}
                  step={1}
                  autoFocus
                  value={customWidth}
                  onChange={(event) => setCustomWidth(event.target.value)}
                />
              </label>
              <span aria-hidden>×</span>
              <label>
                <span>{t('mediaResolutionHeight')}</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={16}
                  max={16384}
                  step={1}
                  value={customHeight}
                  onChange={(event) => setCustomHeight(event.target.value)}
                />
              </label>
            </div>
            <div className={styles.description}>{t('mediaResolutionCustomDescription')}</div>
          </div>
        </Modal>
      ) : null}
    </div>
  )
}
