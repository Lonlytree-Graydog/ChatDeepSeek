import { useEffect, useState } from 'react'
import { useTranslate, type TranslationKey } from '../../i18n/index.js'
import { ApiError } from '../../services/api/client.js'
import {
  listLmStudioModels,
  loadLmStudioConfig,
  storeLmStudioConfig,
  useLmStudioConfig,
} from '../../services/api/lmStudio.js'
import { Button } from '../base/Button.js'
import styles from './Settings.module.css'

type Status = {
  tone: 'idle' | 'ready' | 'error'
  key: TranslationKey
  params?: Record<string, string | number>
} | null

export const LmStudioSettings = () => {
  const t = useTranslate()
  const config = useLmStudioConfig((state) => state.config)
  const loaded = useLmStudioConfig((state) => state.loaded)
  const [baseUrl, setBaseUrl] = useState(config.baseUrl)
  const [model, setModel] = useState(config.model)
  const [contextWindow, setContextWindow] = useState(String(config.contextWindow))
  const [models, setModels] = useState<string[]>([])
  const [busy, setBusy] = useState<'models' | 'save' | null>(null)
  const [status, setStatus] = useState<Status>(null)

  useEffect(() => {
    if (!loaded) {
      void loadLmStudioConfig().catch(() => {
        setStatus({ tone: 'error', key: 'lmStudioSettingsLoadFailed' })
      })
    }
  }, [loaded])

  useEffect(() => {
    setBaseUrl(config.baseUrl)
    setModel(config.model)
    setContextWindow(String(config.contextWindow))
  }, [config])

  const reportError = (error: unknown) => {
    setStatus({
      tone: 'error',
      key: 'lmStudioSettingsRequestFailed',
      params: {
        message:
          error instanceof ApiError && error.localMessage
            ? t(error.localMessage.key, error.localMessage.params)
            : error instanceof Error
              ? error.message
              : String(error),
      },
    })
  }

  const fetchModels = async () => {
    if (busy) {
      return
    }
    setBusy('models')
    setStatus(null)
    try {
      const available = await listLmStudioModels(baseUrl.trim())
      setModels(available)
      if (!available.includes(model)) {
        setModel(available[0] ?? '')
      }
      setStatus({
        tone: available.length > 0 ? 'ready' : 'error',
        key: available.length > 0 ? 'lmStudioModelsFound' : 'lmStudioNoModels',
        params: { count: available.length },
      })
    } catch (error) {
      reportError(error)
    } finally {
      setBusy(null)
    }
  }

  const save = async () => {
    if (busy) {
      return
    }
    setBusy('save')
    setStatus(null)
    try {
      await storeLmStudioConfig({
        baseUrl: baseUrl.trim(),
        model: model.trim(),
        contextWindow: Number(contextWindow),
      })
      setStatus({ tone: 'ready', key: 'lmStudioSettingsSaved' })
    } catch (error) {
      reportError(error)
    } finally {
      setBusy(null)
    }
  }

  return (
    <section
      className={`${styles.settingsGroup} ${styles.modelWorkspaceSubsection}`}
      aria-labelledby="settings-lm-studio-title"
    >
      <div className={styles.settingsGroupHeader}>
        <div className={styles.settingsGroupText}>
          <h3 id="settings-lm-studio-title" className={styles.settingsGroupTitle}>
            {t('lmStudioSettingsTitle')}
          </h3>
          <p className={styles.settingsGroupDescription}>{t('lmStudioSettingsDescription')}</p>
        </div>
        <div className={styles.settingsProviderBadge}>
          <span>{t('mediaProviderLabel')}</span>
          <strong>LM Studio</strong>
        </div>
      </div>
      <div className={styles.lmStudioForm}>
        <label>
          <span>{t('lmStudioServerAddress')}</span>
          <input
            type="url"
            spellCheck={false}
            value={baseUrl}
            placeholder="http://127.0.0.1:1234/v1"
            onChange={(event) => setBaseUrl(event.target.value)}
          />
          <small>{t('lmStudioServerAddressHint')}</small>
        </label>
        <div className={styles.lmStudioModelRow}>
          <label>
            <span>{t('lmStudioModel')}</span>
            <input
              type="text"
              list="lm-studio-models"
              spellCheck={false}
              value={model}
              placeholder={t('lmStudioModelPlaceholder')}
              onChange={(event) => setModel(event.target.value)}
            />
            <datalist id="lm-studio-models">
              {models.map((item) => (
                <option key={item} value={item} />
              ))}
            </datalist>
          </label>
          <Button
            variant="outlined"
            size="m"
            disabled={busy !== null || !baseUrl.trim()}
            onClick={() => void fetchModels()}
          >
            {t(busy === 'models' ? 'lmStudioReadingModels' : 'lmStudioReadModels')}
          </Button>
        </div>
        <label>
          <span>{t('lmStudioContextWindow')}</span>
          <input
            type="number"
            min={1024}
            max={2_000_000}
            step={1024}
            inputMode="numeric"
            value={contextWindow}
            onChange={(event) => setContextWindow(event.target.value)}
          />
          <small>{t('lmStudioContextWindowHint')}</small>
        </label>
      </div>
      <div className={styles.lmStudioFooter}>
        <span
          className={status?.tone === 'error' ? styles.error : styles.description}
          role={status?.tone === 'error' ? 'alert' : 'status'}
          aria-live="polite"
        >
          {status ? t(status.key, status.params) : t('lmStudioTextOnlyHint')}
        </span>
        <Button
          size="m"
          disabled={busy !== null || !baseUrl.trim() || !model.trim()}
          onClick={() => void save()}
        >
          {t(busy === 'save' ? 'saving' : 'save')}
        </Button>
      </div>
    </section>
  )
}
