import { useEffect, useState, type KeyboardEvent } from 'react'
import { ApiError } from '../../services/api/client.js'
import {
  loadSpeechRecognitionConfig,
  storeSpeechRecognitionConfig,
  useSpeechRecognitionConfig,
  type SpeechRecognitionConfig,
  type SpeechRecognitionProvider,
} from '../../services/api/speech.js'
import { useSettings } from '../../services/settings.js'
import { useTranslate } from '../../i18n/index.js'
import { Button } from '../base/Button.js'
import { useVoiceInput } from '../chatInput/useVoiceInput.js'
import styles from './Settings.module.css'

/**
 * 语音识别的应用级选择。CapsWriter 的模式、模型和资源管理仍由它的本机
 * 服务负责；这里只保存 ChatDeepSeek 要连接的地址，并提供一次真实转写测试。
 */
export const SpeechRecognitionSettings = () => {
  const t = useTranslate()
  const config = useSpeechRecognitionConfig((state) => state.config)
  const loaded = useSpeechRecognitionConfig((state) => state.loaded)
  const apiKeyConfigured = useSettings((state) => state.apiKeyConfigured)
  const [draft, setDraft] = useState<SpeechRecognitionConfig>(config)
  const [initialized, setInitialized] = useState(false)
  const [loadingError, setLoadingError] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [saveError, setSaveError] = useState<'invalid' | 'failed' | null>(null)
  const [testResult, setTestResult] = useState('')
  const voice = useVoiceInput((text) => setTestResult(text))

  useEffect(() => {
    void loadSpeechRecognitionConfig().catch(() => setLoadingError(true))
  }, [])

  useEffect(() => {
    if (loaded && !initialized) {
      setDraft(config)
      setInitialized(true)
    }
  }, [config, initialized, loaded])

  const dirty =
    initialized &&
    (draft.provider !== config.provider ||
      (draft.provider === 'capsWriter' && draft.capsWriterUrl !== config.capsWriterUrl))

  const selectProvider = (provider: SpeechRecognitionProvider) => {
    if (provider === draft.provider) {
      return
    }
    voice.cancel()
    setDraft((current) => ({ ...current, provider }))
    setTestResult('')
    setSaved(false)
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
    const providers: SpeechRecognitionProvider[] = ['deepseek', 'capsWriter']
    const current = providers.indexOf(provider)
    const next =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? providers.length - 1
          : (current + (event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 1) + 2) % 2
    selectProvider(providers[next])
    const options =
      event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="radio"]')
    options?.[next]?.focus()
  }

  const save = async () => {
    if (!dirty || saving) {
      return
    }
    setSaving(true)
    setSaved(false)
    setSaveError(null)
    try {
      const next = await storeSpeechRecognitionConfig({
        provider: draft.provider,
        capsWriterUrl:
          draft.provider === 'capsWriter' ? draft.capsWriterUrl.trim() : config.capsWriterUrl,
      })
      setDraft(next)
      setSaved(true)
      setTestResult('')
      voice.cancel()
    } catch (cause) {
      setSaveError(
        cause instanceof ApiError && cause.code === 'invalid_speech_service_url'
          ? 'invalid'
          : 'failed'
      )
    } finally {
      setSaving(false)
    }
  }

  const test = () => {
    if (voice.status !== 'idle') {
      void voice.toggle()
      return
    }
    if (!initialized || dirty || saving) {
      return
    }
    setTestResult('')
    void voice.toggle()
  }

  const testBusy = voice.status !== 'idle'
  const cloudReady = draft.provider !== 'deepseek' || apiKeyConfigured
  const testAvailable = initialized && !dirty && !saving && voice.available && cloudReady

  return (
    <section
      className={`${styles.settingsGroup} ${styles.settingsGroupSecondary} ${styles.speechGroup}`}
      aria-labelledby="settings-speech-recognition-title"
    >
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

          {draft.provider === 'capsWriter' ? (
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
                    setDraft((current) => ({ ...current, capsWriterUrl: event.target.value }))
                    setSaved(false)
                    setSaveError(null)
                  }}
                />
              </label>
              <p id="settings-speech-local-note" className={styles.speechLocalNote}>
                {t('speechCapsWriterNote')}
              </p>
            </div>
          ) : null}

          <div className={styles.speechSaveRow}>
            <div className={styles.speechSaveStatus} role="status">
              {saveError === 'invalid'
                ? t('speechRecognitionInvalidUrl')
                : saveError === 'failed'
                  ? t('speechRecognitionSaveFailed')
                  : saved
                    ? t('speechRecognitionSaved')
                    : dirty
                      ? t('speechRecognitionUnsaved')
                      : ''}
            </div>
            <Button disabled={!dirty || saving} onClick={() => void save()}>
              {saving ? t('saving') : t('save')}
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
                <span>{t('voiceInputApiKeyMissing')}</span>
              ) : dirty ? (
                <span>{t('speechRecognitionTestSaveFirst')}</span>
              ) : (
                <span>{t('speechRecognitionTestHint')}</span>
              )}
            </div>
          </div>
        </>
      )}
    </section>
  )
}
