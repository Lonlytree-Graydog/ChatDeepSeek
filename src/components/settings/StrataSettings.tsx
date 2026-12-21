import clsx from 'clsx'
import { useEffect, useState } from 'react'
import { useTranslate, type TranslationKey } from '../../i18n/index.js'
import { ApiError } from '../../services/api/client.js'
import {
  checkStrataConnection,
  DEFAULT_STRATA_CONTEXT_WINDOW,
  listStrataModels,
  loadStrataConfig,
  MAX_STRATA_MODELS,
  storeStrataConfig,
  useStrataConfig,
  type StrataConfig,
  type StrataModelProfile,
} from '../../services/api/strata.js'
import { formatTokenCount } from '../../services/chat/context.js'
import {
  mergeDiscoveredLocalModels,
  type LocalEngineProfileDraft,
} from '../../services/chat/lmStudioProfiles.js'
import { Button } from '../base/Button.js'
import { IconChevronDownOutline14, IconEditOutline16, IconTrashOutline16 } from '../base/icons.js'
import { IconButton } from '../base/IconButton.js'
import { Modal } from '../base/Modal.js'
import { Switch } from '../base/Switch.js'
import { SettingsCollapsibleRegion } from './SettingsCollapsibleRegion.js'
import styles from './Settings.module.css'

type Status = {
  tone: 'idle' | 'ready' | 'error'
  key: TranslationKey
  params?: Record<string, string | number>
} | null

const blankProfile = (): LocalEngineProfileDraft => ({
  model: '',
  contextWindow: String(DEFAULT_STRATA_CONTEXT_WINDOW),
  supportsImages: false,
})

const toDraft = (profile: StrataModelProfile): LocalEngineProfileDraft => ({
  model: profile.model,
  contextWindow: String(profile.contextWindow),
  supportsImages: profile.supportsImages,
})

const getDraftProfiles = (config: StrataConfig): LocalEngineProfileDraft[] => {
  if (config.models.length > 0) {
    return config.models.map(toDraft)
  }
  return [blankProfile()]
}

const normalizeDrafts = (profiles: LocalEngineProfileDraft[]): StrataModelProfile[] =>
  profiles.map((profile) => ({
    model: profile.model.trim(),
    contextWindow: Number(profile.contextWindow),
    supportsImages: profile.supportsImages,
  }))

export const StrataSettings = ({
  expanded,
  onToggle,
}: {
  expanded: boolean
  onToggle: () => void
}) => {
  const t = useTranslate()
  const config = useStrataConfig((state) => state.config)
  const loaded = useStrataConfig((state) => state.loaded)
  const connection = useStrataConfig((state) => state.connection)
  const [editing, setEditing] = useState(false)
  const [opening, setOpening] = useState(false)
  const [baseUrl, setBaseUrl] = useState(config.baseUrl)
  const [apiKey, setApiKey] = useState('')
  const [clearApiKey, setClearApiKey] = useState(false)
  const [profiles, setProfiles] = useState<LocalEngineProfileDraft[]>(getDraftProfiles(config))
  const [availableModels, setAvailableModels] = useState<StrataModelProfile[]>([])
  const [busy, setBusy] = useState<'models' | 'save' | null>(null)
  const [status, setStatus] = useState<Status>(null)
  const [loadError, setLoadError] = useState<TranslationKey | null>(null)

  useEffect(() => {
    if (!loaded) {
      void loadStrataConfig().catch(() => {
        setLoadError('strataSettingsLoadFailed')
      })
    }
  }, [loaded])

  useEffect(() => {
    if (!loaded || !config.configured) {
      return
    }
    void checkStrataConnection(config)
    if (!expanded) {
      return
    }
    const timer = setInterval(() => {
      void checkStrataConnection()
    }, 15_000)
    return () => clearInterval(timer)
  }, [config, expanded, loaded])

  const reportError = (failure: unknown) => {
    setStatus({
      tone: 'error',
      key: 'strataSettingsRequestFailed',
      params: {
        message:
          failure instanceof ApiError && failure.localMessage
            ? t(failure.localMessage.key, failure.localMessage.params)
            : failure instanceof Error
              ? failure.message
              : String(failure),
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
      const current = loaded ? config : await loadStrataConfig()
      setBaseUrl(current.baseUrl)
      setApiKey('')
      setClearApiKey(false)
      setProfiles(getDraftProfiles(current))
      setAvailableModels([])
      setStatus(null)
      setEditing(true)
    } catch {
      setLoadError('strataSettingsLoadFailed')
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
      const { models } = await listStrataModels({
        baseUrl: baseUrl.trim(),
        ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}),
      })
      setAvailableModels(models)
      setProfiles((current) =>
        mergeDiscoveredLocalModels({
          profiles: current,
          discoveredModels: models,
          defaultContextWindow: DEFAULT_STRATA_CONTEXT_WINDOW,
          maxModels: MAX_STRATA_MODELS,
        })
      )
      setStatus({
        tone: models.length > 0 ? 'ready' : 'error',
        key: models.length > 0 ? 'strataModelsFound' : 'strataNoModels',
        params: { count: models.length },
      })
    } catch (failure) {
      reportError(failure)
    } finally {
      setBusy(null)
    }
  }

  const updateProfile = (index: number, patch: Partial<LocalEngineProfileDraft>) => {
    setProfiles((current) =>
      current.map((profile, profileIndex) =>
        profileIndex === index ? { ...profile, ...patch } : profile
      )
    )
  }

  const changeModel = (index: number, model: string) => {
    const discovered = availableModels.find((item) => item.model === model)
    updateProfile(index, {
      model,
      ...(discovered
        ? {
            contextWindow: String(discovered.contextWindow),
            supportsImages: discovered.supportsImages,
          }
        : {}),
    })
  }

  const addProfile = () => {
    if (profiles.length >= MAX_STRATA_MODELS) {
      return
    }
    const used = new Set(profiles.map((profile) => profile.model.trim()))
    const discovered = availableModels.find((item) => !used.has(item.model))
    setProfiles((current) => [
      ...current,
      {
        model: discovered?.model ?? '',
        contextWindow: String(discovered?.contextWindow ?? DEFAULT_STRATA_CONTEXT_WINDOW),
        supportsImages: discovered?.supportsImages ?? false,
      },
    ])
  }

  const removeProfile = (index: number) => {
    setProfiles((current) => {
      if (current.length <= 1) {
        return [blankProfile()]
      }
      return current.filter((_, profileIndex) => profileIndex !== index)
    })
  }

  const normalizedProfiles = normalizeDrafts(profiles)
  const uniqueModels = new Set(normalizedProfiles.map((profile) => profile.model))
  const profilesValid =
    normalizedProfiles.length > 0 &&
    normalizedProfiles.length <= MAX_STRATA_MODELS &&
    uniqueModels.size === normalizedProfiles.length &&
    normalizedProfiles.every(
      (profile) =>
        profile.model.length > 0 &&
        Number.isSafeInteger(profile.contextWindow) &&
        profile.contextWindow >= 1024 &&
        profile.contextWindow <= 2_000_000
    )
  const canSave = Boolean(baseUrl.trim()) && profilesValid && !(apiKey.trim() && clearApiKey)
  const showProfileValidation =
    !profilesValid && profiles.some((profile) => profile.model.trim().length > 0)

  const save = async () => {
    if (busy || !canSave) {
      return
    }
    setBusy('save')
    setStatus(null)
    try {
      const defaultProfile =
        normalizedProfiles.find((profile) => profile.model === config.model) ??
        normalizedProfiles[0]
      const saved = await storeStrataConfig({
        baseUrl: baseUrl.trim(),
        model: defaultProfile.model,
        contextWindow: defaultProfile.contextWindow,
        supportsImages: defaultProfile.supportsImages,
        models: normalizedProfiles,
        ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}),
        ...(clearApiKey ? { clearApiKey: true } : {}),
      })
      void checkStrataConnection(saved)
      setEditing(false)
      setStatus(null)
    } catch (failure) {
      reportError(failure)
    } finally {
      setBusy(null)
    }
  }

  const connected = connection === 'connected'
  const connectionLabel = connected ? t('strataConnected') : t('strataNotConnected')

  return (
    <>
      <section
        className={`${styles.settingsGroup} ${styles.modelWorkspaceSubsection}`}
        aria-labelledby="settings-strata-title"
      >
        <button
          type="button"
          className={styles.settingsGroupToggle}
          aria-expanded={expanded}
          aria-controls="settings-strata-content"
          onClick={onToggle}
        >
          <span className={styles.settingsGroupText}>
            <span id="settings-strata-title" className={styles.lmStudioTitle}>
              {t('strataSettingsTitle')}
              <span
                className={clsx(
                  styles.lmStudioConnectionDot,
                  connected && styles.lmStudioConnectionDotConnected
                )}
                role="img"
                aria-label={connectionLabel}
                title={connectionLabel}
              />
            </span>
            <span className={styles.settingsGroupDescription}>
              {t('strataSettingsDescription')}
            </span>
          </span>
          <span className={styles.settingsProviderBadge}>
            <span>{t('mediaProviderLabel')}</span>
            <strong>Strata</strong>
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
        <SettingsCollapsibleRegion id="settings-strata-content" expanded={expanded}>
          {loadError ? (
            <div className={styles.error} role="alert">
              {t(loadError)}
            </div>
          ) : null}
          {config.configured ? (
            <div className={styles.lmStudioCurrent}>
              <div className={styles.lmStudioCurrentHeader}>
                <div className={styles.lmStudioCurrentIntro}>
                  <span className={styles.lmStudioCurrentTitle}>
                    {t('strataConfiguredModelCount', { count: config.models.length })}
                  </span>
                  <span className={styles.lmStudioServerUrl} title={config.baseUrl}>
                    {config.baseUrl}
                  </span>
                </div>
                <IconButton
                  icon={<IconEditOutline16 />}
                  tooltip={t('strataEditConnection')}
                  disabled={opening}
                  onClick={() => void openEditor()}
                />
              </div>
              <div
                className={styles.lmStudioModelList}
                role="list"
                aria-label={t('strataConfiguredModels')}
              >
                {config.models.map((profile) => (
                  <div className={styles.lmStudioModelItem} role="listitem" key={profile.model}>
                    <span className={styles.lmStudioModelName} title={profile.model}>
                      {profile.model}
                    </span>
                    <span className={styles.lmStudioModelBadge}>
                      {t('strataModelContext', {
                        context: formatTokenCount(profile.contextWindow),
                      })}
                    </span>
                    <span
                      className={clsx(
                        styles.lmStudioModelBadge,
                        profile.supportsImages && styles.lmStudioModelBadgeFeatured
                      )}
                    >
                      {t(profile.supportsImages ? 'strataImagesEnabled' : 'strataTextOnly')}
                    </span>
                  </div>
                ))}
              </div>
              {config.apiKeyConfigured ? (
                <div className={styles.strataApiKeySaved}>{t('strataApiKeyStored')}</div>
              ) : null}
            </div>
          ) : (
            <div className={styles.lmStudioEmpty}>
              <span>{t('strataNotConnected')}</span>
              <Button
                variant="outlined"
                size="m"
                disabled={opening}
                onClick={() => void openEditor()}
              >
                {t(opening ? 'strataOpeningSettings' : 'strataConfigureConnection')}
              </Button>
            </div>
          )}
        </SettingsCollapsibleRegion>
      </section>

      {editing ? (
        <Modal
          title={t('strataConfigureTitle')}
          closable
          closeOnEscape={false}
          closeOnBackdrop={false}
          className={clsx(styles.mediaProviderModal, styles.lmStudioModal)}
          mainClassName={styles.mediaProviderModalMain}
          onClose={() => {
            if (!busy) {
              setEditing(false)
            }
          }}
          footer={
            <Button
              className={styles.lmStudioSaveButton}
              disabled={busy !== null || !canSave}
              onClick={() => void save()}
            >
              {t(busy === 'save' ? 'saving' : 'save')}
            </Button>
          }
        >
          <div className={`${styles.mediaProviderForm} ${styles.lmStudioModalForm}`}>
            <label>
              <span>{t('strataServerAddress')}</span>
              <input
                type="url"
                spellCheck={false}
                value={baseUrl}
                placeholder="http://127.0.0.1:8080/v1"
                onChange={(event) => {
                  setBaseUrl(event.target.value)
                  setAvailableModels([])
                }}
              />
              <small>{t('strataServerAddressHint')}</small>
            </label>

            <label>
              <span>{t('strataApiKey')}</span>
              <input
                type="password"
                autoComplete="off"
                spellCheck={false}
                value={apiKey}
                placeholder={
                  config.apiKeyConfigured
                    ? t('strataApiKeySavedPlaceholder')
                    : t('strataApiKeyPlaceholder')
                }
                onChange={(event) => {
                  setApiKey(event.target.value)
                  if (event.target.value) {
                    setClearApiKey(false)
                  }
                }}
              />
              <small>{t('strataApiKeyHint')}</small>
            </label>

            {config.apiKeyConfigured && !apiKey.trim() ? (
              <div className={styles.strataApiKeySaved}>
                <div>
                  <span>{t('strataApiKeyStored')}</span>
                  <small>{t('strataApiKeyStoredHint')}</small>
                </div>
                <Switch
                  checked={clearApiKey}
                  ariaLabel={t('strataApiKeyRemove')}
                  onChange={setClearApiKey}
                />
              </div>
            ) : null}

            <div className={styles.lmStudioModelsHeader}>
              <div>
                <span>{t('strataModels')}</span>
                <small>{t('strataModelsHint', { max: MAX_STRATA_MODELS })}</small>
              </div>
              <Button
                variant="outlined"
                size="m"
                disabled={busy !== null || !baseUrl.trim()}
                onClick={() => void fetchModels()}
              >
                {t(busy === 'models' ? 'strataReadingModels' : 'strataReadModels')}
              </Button>
            </div>

            <div className={styles.lmStudioProfiles}>
              {profiles.map((profile, index) => (
                <div className={styles.lmStudioProfile} key={index}>
                  <div className={styles.lmStudioProfileHeader}>
                    <label>
                      <span>{t('strataModelIndex', { index: index + 1 })}</span>
                      <input
                        type="text"
                        list="strata-models"
                        spellCheck={false}
                        value={profile.model}
                        placeholder={t('strataModelPlaceholder')}
                        onChange={(event) => changeModel(index, event.target.value)}
                      />
                    </label>
                    <IconButton
                      icon={<IconTrashOutline16 />}
                      tooltip={t('strataRemoveModel')}
                      disabled={profiles.length <= 1 || busy !== null}
                      onClick={() => removeProfile(index)}
                    />
                  </div>
                  <div className={styles.lmStudioProfileSettings}>
                    <label>
                      <span>{t('strataContextWindow')}</span>
                      <input
                        type="number"
                        min={1024}
                        max={2_000_000}
                        step={1024}
                        inputMode="numeric"
                        value={profile.contextWindow}
                        onChange={(event) =>
                          updateProfile(index, { contextWindow: event.target.value })
                        }
                      />
                    </label>
                    <div className={styles.lmStudioImageSupport}>
                      <div>
                        <span>{t('strataSupportsImages')}</span>
                        <small>{t('strataSupportsImagesHint')}</small>
                      </div>
                      <Switch
                        checked={profile.supportsImages}
                        ariaLabel={t('strataSupportsImagesForModel', {
                          model: profile.model || index + 1,
                        })}
                        onChange={(supportsImages) => updateProfile(index, { supportsImages })}
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
            <datalist id="strata-models">
              {availableModels.map((model) => (
                <option key={model.model} value={model.model} />
              ))}
            </datalist>
            <Button
              variant="outlined"
              size="m"
              disabled={busy !== null || profiles.length >= MAX_STRATA_MODELS}
              onClick={addProfile}
            >
              {t('strataAddModel')}
            </Button>

            <div className={styles.description}>{t('strataTextOnlyHint')}</div>
            <div
              className={`${styles.lmStudioModalStatus} ${
                status?.tone === 'error' ||
                (!status && (showProfileValidation || (apiKey.trim() && clearApiKey)))
                  ? styles.error
                  : ''
              }`}
              role={
                status?.tone === 'error' ||
                (!status && (showProfileValidation || (apiKey.trim() && clearApiKey)))
                  ? 'alert'
                  : 'status'
              }
              aria-live="polite"
            >
              {status
                ? t(status.key, status.params)
                : apiKey.trim() && clearApiKey
                  ? t('strataApiKeyConflict')
                  : showProfileValidation
                    ? t('strataModelsInvalid')
                    : null}
            </div>
          </div>
        </Modal>
      ) : null}
    </>
  )
}
