import { useEffect, useState, type KeyboardEvent } from 'react'
import { ApiError } from '../../services/api/client.js'
import {
  loadSpeechRecognitionConfig,
  storeSpeechRecognitionConfig,
  useSpeechRecognitionConfig,
  type SpeechRecognitionConfig,
  type SpeechRecognitionConfigInput,
  type SpeechRecognitionProvider,
} from '../../services/api/speech.js'
import { useSettings } from '../../services/settings.js'
import { useTranslate, type TranslationKey } from '../../i18n/index.js'
import { Button } from '../base/Button.js'
import { Modal } from '../base/Modal.js'
import { showToast } from '../base/toastState.js'
import { useVoiceInput } from '../chatInput/useVoiceInput.js'
import styles from './Settings.module.css'

type SpeechRecognitionDraft = {
  provider: SpeechRecognitionProvider
  capsWriterUrl: string
  openAICompatibleBaseUrl: string
  openAICompatibleModel: string
  openAICompatibleApiKey: string
}

type SaveError = 'invalidLocalUrl' | 'invalidCloudUrl' | 'incompleteCloud' | 'failed' | null

const draftFromConfig = (config: SpeechRecognitionConfig): SpeechRecognitionDraft => ({
  provider: config.provider,
  capsWriterUrl: config.capsWriterUrl,
  openAICompatibleBaseUrl: config.openAICompatibleBaseUrl,
  openAICompatibleModel: config.openAICompatibleModel,
  openAICompatibleApiKey: '',
})

const speechProviderLabelKey = (provider: SpeechRecognitionProvider) =>
  provider === 'capsWriter'
    ? 'speechProviderCapsWriter'
    : provider === 'openAICompatible'
      ? 'speechProviderOpenAICompatible'
      : 'speechProviderDeepSeek'

const speechProviderKindKey = (provider: SpeechRecognitionProvider) =>
  provider === 'capsWriter' ? 'speechProviderLocal' : 'speechProviderCloud'

const speechProviderDescriptionKey = (provider: SpeechRecognitionProvider) =>
  provider === 'capsWriter'
    ? 'speechProviderCapsWriterDescription'
    : provider === 'openAICompatible'
      ? 'speechProviderOpenAICompatibleDescription'
      : 'speechProviderDeepSeekDescription'

/**
 * 语音识别的应用级选择。主页面只展示当前方案；三种方案的详细配置放在
 * 独立弹窗中。CapsWriter 的模式、模型和资源管理仍由本机服务负责。
 */
export const SpeechRecognitionSettings = () => {
  const t = useTranslate()
  const config = useSpeechRecognitionConfig((state) => state.config)
  const loaded = useSpeechRecognitionConfig((state) => state.loaded)
  const apiKeyConfigured = useSettings((state) => state.apiKeyConfigured)
  const [draft, setDraft] = useState<SpeechRecognitionDraft>(() => draftFromConfig(config))
  const [initialized, setInitialized] = useState(false)
  const [loadingError, setLoadingError] = useState(false)
  const [saving, setSaving] = useState(false)
  const [configOpen, setConfigOpen] = useState(false)
  const [saveError, setSaveError] = useState<SaveError>(null)
  const [testResult, setTestResult] = useState('')
  const voice = useVoiceInput((text) => setTestResult(text))

  useEffect(() => {
    void loadSpeechRecognitionConfig().catch(() => setLoadingError(true))
  }, [])

  useEffect(() => {
    if (loaded && !initialized) {
      setDraft(draftFromConfig(config))
      setInitialized(true)
    }
  }, [config, initialized, loaded])

  const dirty =
    initialized &&
    (draft.provider !== config.provider ||
      (draft.provider === 'capsWriter' && draft.capsWriterUrl !== config.capsWriterUrl) ||
      (draft.provider === 'openAICompatible' &&
        (draft.openAICompatibleBaseUrl !== config.openAICompatibleBaseUrl ||
          draft.openAICompatibleModel !== config.openAICompatibleModel ||
          Boolean(draft.openAICompatibleApiKey.trim()))))

  const selectProvider = (provider: SpeechRecognitionProvider) => {
    if (provider === draft.provider) {
      return
    }
    setDraft((current) => ({ ...current, provider }))
    setSaveError(null)
  }

  const moveProvider = (
    event: KeyboardEvent<HTMLButtonElement>,
    provider: SpeechRecognitionProvider
  ) => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) {
      return
    }
    event.preventDefault()
    const providers: SpeechRecognitionProvider[] = ['deepseek', 'openAICompatible', 'capsWriter']
    const current = providers.indexOf(provider)
    const next =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? providers.length - 1
          : (current +
              (event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 1) +
              providers.length) %
            providers.length
    selectProvider(providers[next])
    const options =
      event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="radio"]')
    options?.[next]?.focus()
  }

  const openConfig = () => {
    voice.cancel()
    setDraft(draftFromConfig(config))
    setTestResult('')
    setSaveError(null)
    setConfigOpen(true)
  }

  const closeConfig = () => {
    if (saving) {
      return
    }
    setDraft(draftFromConfig(config))
    setSaveError(null)
    setConfigOpen(false)
  }

  const save = async () => {
    if (!dirty || saving) {
      return
    }
    setSaving(true)
    setSaveError(null)
    const input: SpeechRecognitionConfigInput = {
      provider: draft.provider,
      capsWriterUrl:
        draft.provider === 'capsWriter' ? draft.capsWriterUrl.trim() : config.capsWriterUrl,
      openAICompatibleBaseUrl:
        draft.provider === 'openAICompatible'
          ? draft.openAICompatibleBaseUrl.trim()
          : config.openAICompatibleBaseUrl,
      openAICompatibleModel:
        draft.provider === 'openAICompatible'
          ? draft.openAICompatibleModel.trim()
          : config.openAICompatibleModel,
      openAICompatibleApiKey:
        draft.provider === 'openAICompatible' && draft.openAICompatibleApiKey.trim()
          ? draft.openAICompatibleApiKey.trim()
          : undefined,
    }
    try {
      const next = await storeSpeechRecognitionConfig(input)
      setDraft(draftFromConfig(next))
      setConfigOpen(false)
      setTestResult('')
      voice.cancel()
      showToast({ key: 'speechRecognitionSaved' })
    } catch (cause) {
      if (cause instanceof ApiError && cause.code === 'invalid_speech_service_url') {
        setSaveError(draft.provider === 'capsWriter' ? 'invalidLocalUrl' : 'invalidCloudUrl')
      } else if (cause instanceof ApiError && cause.code === 'invalid_speech_provider_settings') {
        setSaveError('incompleteCloud')
      } else {
        setSaveError('failed')
      }
    } finally {
      setSaving(false)
    }
  }

  const test = () => {
    if (voice.status !== 'idle') {
      void voice.toggle()
      return
    }
    if (!initialized || configOpen || saving) {
      return
    }
    setTestResult('')
    void voice.toggle()
  }

  const testBusy = voice.status !== 'idle'
  const cloudReady =
    config.provider === 'capsWriter' ||
    (config.provider === 'openAICompatible'
      ? Boolean(
          config.openAICompatibleBaseUrl &&
          config.openAICompatibleModel &&
          config.openAICompatibleApiKeyConfigured
        )
      : apiKeyConfigured)
  const testAvailable = initialized && !configOpen && !saving && voice.available && cloudReady
  const currentEndpoint =
    config.provider === 'capsWriter'
      ? config.capsWriterUrl
      : config.provider === 'openAICompatible'
        ? `${config.openAICompatibleBaseUrl}${config.openAICompatibleModel ? ` · ${config.openAICompatibleModel}` : ''}`
        : 'DeepSeek API'
  const saveErrorKey: TranslationKey | null =
    saveError === 'invalidLocalUrl'
      ? 'speechRecognitionInvalidUrl'
      : saveError === 'invalidCloudUrl'
        ? 'speechRecognitionInvalidCloudUrl'
        : saveError === 'incompleteCloud'
          ? 'speechRecognitionIncompleteCloud'
          : saveError === 'failed'
            ? 'speechRecognitionSaveFailed'
            : null

  return (
    <section className={styles.settingsGroup} aria-labelledby="settings-speech-recognition-title">
      <div className={styles.speechHeader}>
        <div className={styles.settingsGroupText}>
          <h3 id="settings-speech-recognition-title" className={styles.settingsGroupTitle}>
            {t('speechRecognitionTitle')}
          </h3>
          <p className={styles.settingsGroupDescription}>{t('speechRecognitionDescription')}</p>
        </div>
        <span className={styles.speechCompatibility}>{t('speechRecognitionCompatibility')}</span>
      </div>

      {loadingError && !initialized ? (
        <div className={styles.error} role="alert">
          {t('speechRecognitionLoadFailed')}
        </div>
      ) : !initialized ? (
        <div className={styles.speechLoading} aria-live="polite">
          {t('speechRecognitionLoading')}
        </div>
      ) : (
        <>
          <div className={styles.speechCurrent}>
            <span className={styles.speechCurrentDot} aria-hidden />
            <div className={styles.speechCurrentText}>
              <span className={styles.speechCurrentLabel}>{t('speechRecognitionCurrent')}</span>
              <strong>
                {t(speechProviderLabelKey(config.provider))}
                <span>{t(speechProviderKindKey(config.provider))}</span>
              </strong>
              <p>{t(speechProviderDescriptionKey(config.provider))}</p>
              <code>{currentEndpoint}</code>
            </div>
            <Button variant="outlined" size="m" onClick={openConfig}>
              {t('speechRecognitionConfigure')}
            </Button>
          </div>

          <div
            className={styles.speechTest}
            role="group"
            aria-labelledby="settings-speech-test-title"
          >
            <div className={styles.speechTestHeader}>
              <div>
                <h4 id="settings-speech-test-title">{t('speechRecognitionTestTitle')}</h4>
                <p>{t('speechRecognitionTestDescription')}</p>
              </div>
              <Button
                variant="outlined"
                size="m"
                disabled={!testAvailable && !testBusy}
                onClick={test}
              >
                {voice.status === 'recording'
                  ? t('speechRecognitionTestStop')
                  : voice.status === 'transcribing'
                    ? t('cancel')
                    : t('speechRecognitionTestStart')}
              </Button>
            </div>
            <div className={styles.speechTestOutput} aria-live="polite">
              {voice.status === 'recording' ? (
                <span className={styles.speechTestProgress}>
                  <span className={styles.speechRecordingDot} aria-hidden />
                  {t('speechRecognitionTestRecording', { seconds: voice.seconds })}
                </span>
              ) : voice.status === 'transcribing' ? (
                <span className={styles.speechTestProgress}>
                  {t('speechRecognitionTestTranscribing')}
                </span>
              ) : voice.error ? (
                <span className={styles.speechTestError}>
                  {t(voice.error.key, voice.error.params)}
                </span>
              ) : testResult ? (
                <>
                  <span className={styles.speechTestResultLabel}>
                    {t('speechRecognitionTestResult')}
                  </span>
                  <blockquote>{testResult}</blockquote>
                </>
              ) : !voice.available ? (
                <span>{t('voiceInputRequiresHttps')}</span>
              ) : !cloudReady ? (
                <span>
                  {t(
                    config.provider === 'openAICompatible'
                      ? 'speechRecognitionIncompleteCloud'
                      : 'voiceInputApiKeyMissing'
                  )}
                </span>
              ) : (
                <span>{t('speechRecognitionTestHint')}</span>
              )}
            </div>
          </div>

          {configOpen ? (
            <Modal
              title={t('speechRecognitionConfigTitle')}
              closable
              closeOnEscape={!saving}
              closeOnBackdrop={!saving}
              className={styles.speechConfigDialog}
              mainClassName={styles.speechConfigDialogMain}
              onClose={closeConfig}
              footer={
                <div className={styles.speechConfigFooter}>
                  <span role="status">{dirty ? t('speechRecognitionUnsaved') : ''}</span>
                  <div>
                    <Button variant="outlined" disabled={saving} onClick={closeConfig}>
                      {t('cancel')}
                    </Button>
                    <Button disabled={!dirty || saving} onClick={() => void save()}>
                      {saving ? t('saving') : t('save')}
                    </Button>
                  </div>
                </div>
              }
            >
              <div className={styles.speechConfigBody}>
                <p className={styles.speechConfigDescription}>
                  {t('speechRecognitionConfigDescription')}
                </p>
                <div
                  className={styles.speechProviders}
                  role="radiogroup"
                  aria-label={t('speechRecognitionProvider')}
                >
                  <button
                    type="button"
                    role="radio"
                    aria-checked={draft.provider === 'deepseek'}
                    tabIndex={draft.provider === 'deepseek' ? 0 : -1}
                    className={`${styles.speechProvider} ${
                      draft.provider === 'deepseek' ? styles.speechProviderActive : ''
                    }`}
                    onClick={() => selectProvider('deepseek')}
                    onKeyDown={(event) => moveProvider(event, 'deepseek')}
                  >
                    <span className={styles.speechProviderHeading}>
                      <span className={styles.speechRouteDot} aria-hidden />
                      <strong>{t('speechProviderDeepSeek')}</strong>
                      <span className={styles.speechProviderKind}>{t('speechProviderCloud')}</span>
                    </span>
                    <span className={styles.speechProviderDescription}>
                      {t('speechProviderDeepSeekDescription')}
                    </span>
                    <code>DeepSeek API</code>
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={draft.provider === 'openAICompatible'}
                    tabIndex={draft.provider === 'openAICompatible' ? 0 : -1}
                    className={`${styles.speechProvider} ${
                      draft.provider === 'openAICompatible' ? styles.speechProviderActive : ''
                    }`}
                    onClick={() => selectProvider('openAICompatible')}
                    onKeyDown={(event) => moveProvider(event, 'openAICompatible')}
                  >
                    <span className={styles.speechProviderHeading}>
                      <span className={styles.speechRouteDot} aria-hidden />
                      <strong>{t('speechProviderOpenAICompatible')}</strong>
                      <span className={styles.speechProviderKind}>{t('speechProviderCloud')}</span>
                    </span>
                    <span className={styles.speechProviderDescription}>
                      {t('speechProviderOpenAICompatibleDescription')}
                    </span>
                    <code>/audio/transcriptions</code>
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={draft.provider === 'capsWriter'}
                    tabIndex={draft.provider === 'capsWriter' ? 0 : -1}
                    className={`${styles.speechProvider} ${
                      draft.provider === 'capsWriter' ? styles.speechProviderActive : ''
                    }`}
                    onClick={() => selectProvider('capsWriter')}
                    onKeyDown={(event) => moveProvider(event, 'capsWriter')}
                  >
                    <span className={styles.speechProviderHeading}>
                      <span className={styles.speechRouteDot} aria-hidden />
                      <strong>{t('speechProviderCapsWriter')}</strong>
                      <span className={styles.speechProviderKind}>{t('speechProviderLocal')}</span>
                    </span>
                    <span className={styles.speechProviderDescription}>
                      {t('speechProviderCapsWriterDescription')}
                    </span>
                    <code>ws://127.0.0.1:6016</code>
                  </button>
                </div>

                {draft.provider === 'deepseek' ? (
                  <p className={styles.speechProviderNote}>
                    {t('speechProviderDeepSeekApiKeyNote')}
                  </p>
                ) : draft.provider === 'openAICompatible' ? (
                  <div className={styles.speechLocal}>
                    <div className={styles.speechCloudFields}>
                      <label className={styles.speechUrlField}>
                        <span>{t('speechCloudBaseUrl')}</span>
                        <input
                          type="url"
                          value={draft.openAICompatibleBaseUrl}
                          placeholder="https://api.example.com/v1"
                          spellCheck={false}
                          onChange={(event) => {
                            setDraft((current) => ({
                              ...current,
                              openAICompatibleBaseUrl: event.target.value,
                            }))
                            setSaveError(null)
                          }}
                        />
                      </label>
                      <label className={styles.speechUrlField}>
                        <span>{t('speechCloudModel')}</span>
                        <input
                          value={draft.openAICompatibleModel}
                          placeholder="whisper-1"
                          spellCheck={false}
                          onChange={(event) => {
                            setDraft((current) => ({
                              ...current,
                              openAICompatibleModel: event.target.value,
                            }))
                            setSaveError(null)
                          }}
                        />
                      </label>
                      <label className={styles.speechUrlField}>
                        <span>{t('speechCloudApiKey')}</span>
                        <input
                          type="password"
                          autoComplete="off"
                          value={draft.openAICompatibleApiKey}
                          placeholder={
                            config.openAICompatibleApiKeyConfigured
                              ? t('speechCloudApiKeyKeep')
                              : t('speechCloudApiKeyPlaceholder')
                          }
                          spellCheck={false}
                          onChange={(event) => {
                            setDraft((current) => ({
                              ...current,
                              openAICompatibleApiKey: event.target.value,
                            }))
                            setSaveError(null)
                          }}
                        />
                      </label>
                    </div>
                    <p className={styles.speechLocalNote}>{t('speechCloudNote')}</p>
                  </div>
                ) : (
                  <div className={styles.speechLocal}>
                    <label className={styles.speechUrlField}>
                      <span>{t('speechCapsWriterUrl')}</span>
                      <input
                        type="url"
                        value={draft.capsWriterUrl}
                        placeholder="ws://127.0.0.1:6016"
                        spellCheck={false}
                        aria-describedby="settings-speech-local-note"
                        onChange={(event) => {
                          setDraft((current) => ({
                            ...current,
                            capsWriterUrl: event.target.value,
                          }))
                          setSaveError(null)
                        }}
                      />
                    </label>
                    <p id="settings-speech-local-note" className={styles.speechLocalNote}>
                      {t('speechCapsWriterNote')}
                    </p>
                  </div>
                )}

                {saveErrorKey ? (
                  <div className={styles.error} role="alert">
                    {t(saveErrorKey)}
                  </div>
                ) : null}
              </div>
            </Modal>
          ) : null}
        </>
      )}
    </section>
  )
}
