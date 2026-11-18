import { useEffect, useState } from 'react'
import { ApiError } from '../../services/api/client.js'
import {
  loadMediaProviders,
  removeMediaProvider,
  storeMediaProvider,
  useMediaProviders,
  type MediaKind,
  type MediaProvider,
  type MediaProviderInput,
} from '../../services/api/media.js'
import { useTranslate } from '../../i18n/index.js'
import { Button } from '../base/Button.js'
import { IconEditOutline16, IconTrashOutline16 } from '../base/icons.js'
import { IconButton } from '../base/IconButton.js'
import { Modal } from '../base/Modal.js'
import { Select } from '../base/Select.js'
import styles from './Settings.module.css'

type ProviderDraft = {
  id?: string
  name: string
  kind: MediaKind
  baseUrl: string
  models: string
  apiKey: string
  imageSize: string
  audioFormat: 'mp3' | 'wav' | 'pcm'
  videoSize: string
  videoDuration: string
  videoFormat: 'mp4' | 'webm'
  voices: string
  defaultVoice: string
}

const emptyDraft = (): ProviderDraft => ({
  name: '',
  kind: 'image',
  baseUrl: '',
  models: '',
  apiKey: '',
  imageSize: '1024x1024',
  audioFormat: 'mp3',
  videoSize: '1280x720',
  videoDuration: '4',
  videoFormat: 'mp4',
  voices: '',
  defaultVoice: '',
})

export const MediaProviderSettings = () => {
  const t = useTranslate()
  const providers = useMediaProviders((state) => state.providers)
  const loading = useMediaProviders((state) => state.loading)
  const [draft, setDraft] = useState<ProviderDraft | null>(null)
  const [deleting, setDeleting] = useState<MediaProvider | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    void loadMediaProviders().catch((cause) => {
      setError(cause instanceof Error ? cause.message : String(cause))
    })
  }, [])

  const editProvider = (provider: MediaProvider) => {
    setError(null)
    setDraft({
      id: provider.id,
      name: provider.name,
      kind: provider.kind,
      baseUrl: provider.baseUrl,
      models: provider.models.join(', '),
      apiKey: '',
      imageSize: provider.imageSize,
      audioFormat: provider.audioFormat,
      videoSize: provider.videoSize,
      videoDuration: provider.videoDuration,
      videoFormat: provider.videoFormat,
      voices: provider.voices.join(', '),
      defaultVoice: provider.defaultVoice,
    })
  }

  const save = async () => {
    if (!draft || busy) {
      return
    }
    const input: MediaProviderInput = {
      id: draft.id,
      name: draft.name.trim(),
      kind: draft.kind,
      baseUrl: draft.baseUrl.trim(),
      models: draft.models
        .split(',')
        .map((model) => model.trim())
        .filter(Boolean),
      apiKey: draft.apiKey.trim() || undefined,
      imageSize: draft.imageSize.trim(),
      audioFormat: draft.audioFormat,
      videoSize: draft.videoSize.trim(),
      videoDuration: draft.videoDuration.trim(),
      videoFormat: draft.videoFormat,
      voices: draft.voices
        .split(',')
        .map((voice) => voice.trim())
        .filter(Boolean),
      defaultVoice: draft.defaultVoice.trim() || undefined,
    }
    setBusy(true)
    setError(null)
    try {
      await storeMediaProvider(input)
      setDraft(null)
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : t('mediaProviderSaveFailed'))
    } finally {
      setBusy(false)
    }
  }

  const confirmDelete = async () => {
    if (!deleting || busy) {
      return
    }
    setBusy(true)
    setError(null)
    try {
      await removeMediaProvider(deleting.id)
      setDeleting(null)
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : t('mediaProviderDeleteFailed'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div className={styles.mediaProviders}>
        <div className={styles.mediaProviderHeader}>
          <div>
            <h3 id="settings-media-generation-title" className={styles.settingsGroupTitle}>
              {t('mediaStudio')}
            </h3>
            <p className={styles.settingsGroupDescription}>{t('mediaProvidersDescription')}</p>
          </div>
          <Button
            variant="outlined"
            size="m"
            disabled={loading}
            onClick={() => {
              setError(null)
              setDraft(emptyDraft())
            }}
          >
            {t('mediaProviderAdd')}
          </Button>
        </div>
        {error && !draft && !deleting ? <div className={styles.error}>{error}</div> : null}
        {!loading && providers.length === 0 ? (
          <div className={styles.mediaProviderEmpty}>{t('mediaProviderEmpty')}</div>
        ) : null}
        {providers.map((provider) => (
          <div key={provider.id} className={styles.mediaProviderRow}>
            <div className={styles.mediaProviderInfo}>
              <div className={styles.mediaProviderName}>{provider.name}</div>
              <div className={styles.mediaProviderMeta}>
                {t(
                  provider.kind === 'image'
                    ? 'mediaKindImage'
                    : provider.kind === 'video'
                      ? 'mediaKindVideo'
                      : 'mediaKindAudio'
                )}{' '}
                ·{' '}
                {provider.models.join(', ')}
              </div>
              <div className={styles.mediaProviderUrl} title={provider.baseUrl}>
                {provider.baseUrl}
              </div>
            </div>
            <div className={styles.mediaProviderActions}>
              <IconButton
                icon={<IconEditOutline16 />}
                tooltip={t('edit')}
                onClick={() => editProvider(provider)}
              />
              <IconButton
                icon={<IconTrashOutline16 />}
                tooltip={t('delete')}
                onClick={() => {
                  setError(null)
                  setDeleting(provider)
                }}
              />
            </div>
          </div>
        ))}
      </div>

      {draft ? (
        <Modal
          title={draft.id ? t('mediaProviderEditTitle') : t('mediaProviderAddTitle')}
          closable
          className={styles.mediaProviderModal}
          mainClassName={styles.mediaProviderModalMain}
          onClose={() => {
            if (!busy) {
              setDraft(null)
            }
          }}
          footer={
            <>
              <Button variant="outlined" disabled={busy} onClick={() => setDraft(null)}>
                {t('cancel')}
              </Button>
              <Button disabled={busy} onClick={() => void save()}>
                {busy ? t('saving') : t('save')}
              </Button>
            </>
          }
        >
          <div className={styles.mediaProviderForm}>
            <label>
              <span>{t('mediaProviderName')}</span>
              <input
                value={draft.name}
                placeholder={t('mediaProviderNamePlaceholder')}
                onChange={(event) => setDraft({ ...draft, name: event.target.value })}
              />
            </label>
            <label>
              <span>{t('mediaProviderKind')}</span>
              <Select
                value={draft.kind}
                ariaLabel={t('mediaProviderKind')}
                className={styles.mediaProviderSelect}
                options={[
                  { value: 'image', label: t('mediaKindImage') },
                  { value: 'audio', label: t('mediaKindAudio') },
                  { value: 'video', label: t('mediaKindVideo') },
                ]}
                onChange={(kind) => setDraft({ ...draft, kind })}
              />
            </label>
            <label>
              <span>{t('mediaProviderBaseUrl')}</span>
              <input
                value={draft.baseUrl}
                placeholder="https://api.example.com/v1"
                spellCheck={false}
                onChange={(event) => setDraft({ ...draft, baseUrl: event.target.value })}
              />
            </label>
            <label>
              <span>{t('mediaProviderModels')}</span>
              <input
                value={draft.models}
                placeholder={
                  draft.kind === 'image'
                    ? 'gpt-image-1, flux-1.1-pro'
                    : draft.kind === 'video'
                      ? 'sora-2, sora-2-pro'
                      : 'gpt-4o-mini-tts'
                }
                spellCheck={false}
                onChange={(event) => setDraft({ ...draft, models: event.target.value })}
              />
            </label>
            {draft.kind === 'image' ? (
              <label>
                <span>{t('mediaProviderImageSize')}</span>
                <input
                  value={draft.imageSize}
                  placeholder="1024x1024"
                  onChange={(event) => setDraft({ ...draft, imageSize: event.target.value })}
                />
              </label>
            ) : draft.kind === 'video' ? (
              <>
                <label>
                  <span>{t('mediaProviderVideoSize')}</span>
                  <input
                    value={draft.videoSize}
                    placeholder="1280x720"
                    onChange={(event) => setDraft({ ...draft, videoSize: event.target.value })}
                  />
                </label>
                <label>
                  <span>{t('mediaProviderVideoDuration')}</span>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={60}
                    step={1}
                    value={draft.videoDuration}
                    placeholder="4"
                    onChange={(event) =>
                      setDraft({ ...draft, videoDuration: event.target.value })
                    }
                  />
                </label>
                <label>
                  <span>{t('mediaProviderVideoFormat')}</span>
                  <Select
                    value={draft.videoFormat}
                    ariaLabel={t('mediaProviderVideoFormat')}
                    className={styles.mediaProviderSelect}
                    options={[
                      { value: 'mp4', label: 'MP4' },
                      { value: 'webm', label: 'WebM' },
                    ]}
                    onChange={(videoFormat) => setDraft({ ...draft, videoFormat })}
                  />
                </label>
                <div className={styles.description}>{t('mediaProviderVideoFormatDescription')}</div>
              </>
            ) : (
              <>
                <label>
                  <span>{t('mediaProviderAudioFormat')}</span>
                  <Select
                    value={draft.audioFormat}
                    ariaLabel={t('mediaProviderAudioFormat')}
                    className={styles.mediaProviderSelect}
                    options={[
                      { value: 'mp3', label: 'MP3' },
                      { value: 'wav', label: 'WAV' },
                      { value: 'pcm', label: 'PCM' },
                    ]}
                    onChange={(audioFormat) => setDraft({ ...draft, audioFormat })}
                  />
                </label>
                <label>
                  <span>{t('mediaProviderVoices')}</span>
                  <input
                    value={draft.voices}
                    placeholder="female, male / alloy, echo, nova"
                    onChange={(event) => {
                      const voices = event.target.value
                      const options = voices
                        .split(',')
                        .map((voice) => voice.trim())
                        .filter(Boolean)
                      setDraft({
                        ...draft,
                        voices,
                        defaultVoice: options.includes(draft.defaultVoice)
                          ? draft.defaultVoice
                          : (options[0] ?? ''),
                      })
                    }}
                  />
                </label>
                <label>
                  <span>{t('mediaProviderDefaultVoice')}</span>
                  <Select
                    value={draft.defaultVoice}
                    ariaLabel={t('mediaProviderDefaultVoice')}
                    className={styles.mediaProviderSelect}
                    placeholder={t('mediaProviderDefaultVoiceAuto')}
                    options={draft.voices
                      .split(',')
                      .map((voice) => voice.trim())
                      .filter(Boolean)
                      .map((voice) => ({ value: voice, label: voice }))}
                    onChange={(defaultVoice) => setDraft({ ...draft, defaultVoice })}
                  />
                </label>
              </>
            )}
            <label>
              <span>{t('mediaProviderApiKey')}</span>
              <input
                type="password"
                autoComplete="off"
                value={draft.apiKey}
                placeholder={
                  draft.id ? t('mediaProviderApiKeyKeep') : t('mediaProviderApiKeyPlaceholder')
                }
                onChange={(event) => setDraft({ ...draft, apiKey: event.target.value })}
              />
            </label>
            <div className={styles.description}>{t('mediaProviderCompatibility')}</div>
            {error ? <div className={styles.error}>{error}</div> : null}
          </div>
        </Modal>
      ) : null}

      {deleting ? (
        <Modal
          title={t('mediaProviderDeleteTitle')}
          onClose={() => {
            if (!busy) {
              setDeleting(null)
            }
          }}
          footer={
            <>
              <Button variant="outlined" disabled={busy} onClick={() => setDeleting(null)}>
                {t('cancel')}
              </Button>
              <Button
                variant="danger"
                disabled={busy}
                onClick={() => void confirmDelete()}
              >
                {t('delete')}
              </Button>
            </>
          }
        >
          <div className={styles.mediaProviderDelete}>
            {t('mediaProviderDeleteDescription', { name: deleting.name })}
            {error ? <div className={styles.error}>{error}</div> : null}
          </div>
        </Modal>
      ) : null}
    </>
  )
}
