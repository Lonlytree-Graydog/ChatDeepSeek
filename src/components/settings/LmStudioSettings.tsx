import { useEffect, useState } from 'react'
import { useTranslate, type TranslationKey } from '../../i18n/index.js'
import { ApiError } from '../../services/api/client.js'
import {
  listLmStudioModels,
  loadLmStudioConfig,
  storeLmStudioConfig,
  useLmStudioConfig,
} from '../../services/api/lmStudio.js'
import { formatTokenCount } from '../../services/chat/context.js'
import { Button } from '../base/Button.js'
import { IconChevronDownOutline14, IconEditOutline16 } from '../base/icons.js'
import { IconButton } from '../base/IconButton.js'
import { Modal } from '../base/Modal.js'
import styles from './Settings.module.css'

type Status = {
  tone: 'idle' | 'ready' | 'error'
  key: TranslationKey
  params?: Record<string, string | number>
} | null

export const LmStudioSettings = ({
  expanded,
  onToggle,
}: {
  expanded: boolean
  onToggle: () => void
}) => {
  const t = useTranslate()
  const config = useLmStudioConfig((state) => state.config)
  const loaded = useLmStudioConfig((state) => state.loaded)
  const [editing, setEditing] = useState(false)
  const [opening, setOpening] = useState(false)
  const [baseUrl, setBaseUrl] = useState(config.baseUrl)
  const [model, setModel] = useState(config.model)
  const [contextWindow, setContextWindow] = useState(String(config.contextWindow))
  const [models, setModels] = useState<string[]>([])
  const [busy, setBusy] = useState<'models' | 'save' | null>(null)
  const [status, setStatus] = useState<Status>(null)
  const [loadError, setLoadError] = useState<TranslationKey | null>(null)

  useEffect(() => {
    if (!loaded) {
      void loadLmStudioConfig().catch(() => {
        setLoadError('lmStudioSettingsLoadFailed')
      })
    }
  }, [loaded])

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

  const openEditor = async () => {
    if (opening) {
      return
    }
    setOpening(true)
    setLoadError(null)
    try {
      const current = loaded ? config : await loadLmStudioConfig()
      setBaseUrl(current.baseUrl)
      setModel(current.model)
      setContextWindow(String(current.contextWindow))
      setModels([])
      setStatus(null)
      setEditing(true)
    } catch {
      setLoadError('lmStudioSettingsLoadFailed')
    } finally {
      setOpening(false)
    }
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
      setEditing(false)
      setStatus(null)
    } catch (error) {
      reportError(error)
    } finally {
      setBusy(null)
    }
  }

  return (
    <>
      <section
        className={`${styles.settingsGroup} ${styles.modelWorkspaceSubsection}`}
        aria-labelledby="settings-lm-studio-title"
      >
        <button
          type="button"
          className={styles.settingsGroupToggle}
          aria-expanded={expanded}
          aria-controls="settings-lm-studio-content"
          onClick={onToggle}
        >
          <span className={styles.settingsGroupText}>
            <span id="settings-lm-studio-title" className={styles.settingsGroupTitle}>
              {t('lmStudioSettingsTitle')}
            </span>
            <span className={styles.settingsGroupDescription}>
              {t('lmStudioSettingsDescription')}
            </span>
          </span>
          <span className={styles.settingsProviderBadge}>
            <span>{t('mediaProviderLabel')}</span>
            <strong>LM Studio</strong>
          </span>
          <span
            className={`${styles.settingsCollapseIcon} ${
              expanded ? styles.settingsCollapseIconOpen : ''
            }`}
            aria-hidden="true"
          >
            <IconChevronDownOutline14 />
          </span>
        </button>
        {expanded ? (
          <div id="settings-lm-studio-content" className={styles.settingsCollapsibleContent}>
            {loadError ? (
              <div className={styles.error} role="alert">
                {t(loadError)}
              </div>
            ) : null}
            {config.configured ? (
              <div className={styles.lmStudioCurrent}>
                <div className={styles.mediaProviderInfo}>
                  <div className={styles.mediaProviderName}>{config.model}</div>
                  <div className={styles.mediaProviderMeta}>
                    {t('lmStudioSummaryContext', {
                      context: formatTokenCount(config.contextWindow),
                    })}
                  </div>
                  <div className={styles.mediaProviderUrl} title={config.baseUrl}>
                    {config.baseUrl}
                  </div>
                </div>
                <IconButton
                  icon={<IconEditOutline16 />}
                  tooltip={t('lmStudioEditConnection')}
                  disabled={opening}
                  onClick={() => void openEditor()}
                />
              </div>
            ) : (
              <div className={styles.lmStudioEmpty}>
                <span>{t('lmStudioNotConnected')}</span>
                <Button
                  variant="outlined"
                  size="m"
                  disabled={opening}
                  onClick={() => void openEditor()}
                >
                  {t(opening ? 'lmStudioOpeningSettings' : 'lmStudioConfigureConnection')}
                </Button>
              </div>
            )}
          </div>
        ) : null}
      </section>

      {editing ? (
        <Modal
          title={t('lmStudioConfigureTitle')}
          closable
          closeOnEscape={false}
          closeOnBackdrop={false}
          className={styles.mediaProviderModal}
          mainClassName={styles.mediaProviderModalMain}
          onClose={() => {
            if (!busy) {
              setEditing(false)
            }
          }}
          footer={
            <Button
              className={styles.lmStudioSaveButton}
              disabled={busy !== null || !baseUrl.trim() || !model.trim()}
              onClick={() => void save()}
            >
              {t(busy === 'save' ? 'saving' : 'save')}
            </Button>
          }
        >
          <div className={`${styles.mediaProviderForm} ${styles.lmStudioModalForm}`}>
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
                className={styles.lmStudioModelButton}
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
            <div className={styles.description}>{t('lmStudioTextOnlyHint')}</div>
            <div
              className={`${styles.lmStudioModalStatus} ${
                status?.tone === 'error' ? styles.error : ''
              }`}
              role={status?.tone === 'error' ? 'alert' : 'status'}
              aria-live="polite"
            >
              {status ? t(status.key, status.params) : null}
            </div>
          </div>
        </Modal>
      ) : null}
    </>
  )
}
