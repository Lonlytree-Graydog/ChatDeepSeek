import clsx from 'clsx'
import { useEffect, useState } from 'react'
import { useTranslate, type TranslationKey } from '../../i18n/index.js'
import { ApiError } from '../../services/api/client.js'
import {
  checkLmStudioConnection,
  DEFAULT_LM_STUDIO_CONTEXT_WINDOW,
  listLmStudioModels,
  loadLmStudioConfig,
  MAX_LM_STUDIO_MODELS,
  storeLmStudioConfig,
  useLmStudioConfig,
  type LmStudioConfig,
  type LmStudioModelProfile,
} from '../../services/api/lmStudio.js'
import { formatTokenCount } from '../../services/chat/context.js'
import {
  mergeDiscoveredLmStudioModels,
  type LmStudioProfileDraft,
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

const blankProfile = (): LmStudioProfileDraft => ({
  model: '',
  contextWindow: String(DEFAULT_LM_STUDIO_CONTEXT_WINDOW),
  supportsImages: false,
})

const toDraft = (profile: LmStudioModelProfile): LmStudioProfileDraft => ({
  model: profile.model,
  contextWindow: String(profile.contextWindow),
  supportsImages: profile.supportsImages,
})

const getDraftProfiles = (config: LmStudioConfig): LmStudioProfileDraft[] => {
  if (config.models.length > 0) {
    return config.models.map(toDraft)
  }
  if (config.model) {
    return [
      {
        model: config.model,
        contextWindow: String(config.contextWindow),
        supportsImages: config.supportsImages,
      },
    ]
  }
  return [blankProfile()]
}

const normalizeDrafts = (profiles: LmStudioProfileDraft[]): LmStudioModelProfile[] =>
  profiles.map((profile) => ({
    model: profile.model.trim(),
    contextWindow: Number(profile.contextWindow),
    supportsImages: profile.supportsImages,
  }))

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
  const connection = useLmStudioConfig((state) => state.connection)
  const [editing, setEditing] = useState(false)
  const [opening, setOpening] = useState(false)
  const [baseUrl, setBaseUrl] = useState(config.baseUrl)
  const [profiles, setProfiles] = useState<LmStudioProfileDraft[]>(getDraftProfiles(config))
  const [availableModels, setAvailableModels] = useState<string[]>([])
  const [visionModels, setVisionModels] = useState<string[]>([])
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

  useEffect(() => {
    if (!loaded || !config.configured) {
      return
    }
    void checkLmStudioConnection(config)
    if (!expanded) {
      return
    }
    const timer = setInterval(() => {
      void checkLmStudioConnection()
    }, 15_000)
    return () => clearInterval(timer)
  }, [config, expanded, loaded])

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
      setProfiles(getDraftProfiles(current))
      setAvailableModels([])
      setVisionModels([])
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
      const { models: available, visionModels: availableVision } = await listLmStudioModels(
        baseUrl.trim()
      )
      setAvailableModels(available)
      setVisionModels(availableVision)
      setProfiles((current) =>
        mergeDiscoveredLmStudioModels({
          profiles: current,
          availableModels: available,
          visionModels: availableVision,
          defaultContextWindow: DEFAULT_LM_STUDIO_CONTEXT_WINDOW,
          maxModels: MAX_LM_STUDIO_MODELS,
        })
      )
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

  const updateProfile = (index: number, patch: Partial<LmStudioProfileDraft>) => {
    setProfiles((current) =>
      current.map((profile, profileIndex) =>
        profileIndex === index ? { ...profile, ...patch } : profile
      )
    )
  }

  const changeModel = (index: number, model: string) => {
    const knownModel = availableModels.includes(model)
    updateProfile(index, {
      model,
      ...(knownModel ? { supportsImages: visionModels.includes(model) } : {}),
    })
  }

  const addProfile = () => {
    if (profiles.length >= MAX_LM_STUDIO_MODELS) {
      return
    }
    const used = new Set(profiles.map((profile) => profile.model.trim()))
    const model = availableModels.find((available) => !used.has(available)) ?? ''
    setProfiles((current) => [
      ...current,
      {
        model,
        contextWindow: String(DEFAULT_LM_STUDIO_CONTEXT_WINDOW),
        supportsImages: visionModels.includes(model),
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
    normalizedProfiles.length <= MAX_LM_STUDIO_MODELS &&
    uniqueModels.size === normalizedProfiles.length &&
    normalizedProfiles.every(
      (profile) =>
        profile.model.length > 0 &&
        Number.isSafeInteger(profile.contextWindow) &&
        profile.contextWindow >= 1024 &&
        profile.contextWindow <= 2_000_000
    )
  const canSave = Boolean(baseUrl.trim()) && profilesValid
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
      const saved = await storeLmStudioConfig({
        baseUrl: baseUrl.trim(),
        model: defaultProfile.model,
        contextWindow: defaultProfile.contextWindow,
        supportsImages: defaultProfile.supportsImages,
        models: normalizedProfiles,
      })
      void checkLmStudioConnection(saved)
      setEditing(false)
      setStatus(null)
    } catch (error) {
      reportError(error)
    } finally {
      setBusy(null)
    }
  }

  const connected = connection === 'connected'
  const connectionLabel = connected ? t('lmStudioConnected') : t('lmStudioNotConnected')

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
            <span id="settings-lm-studio-title" className={styles.lmStudioTitle}>
              {t('lmStudioSettingsTitle')}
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
        <SettingsCollapsibleRegion id="settings-lm-studio-content" expanded={expanded}>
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
                    {t('lmStudioConfiguredModelCount', { count: config.models.length })}
                  </span>
                  <span className={styles.lmStudioServerUrl} title={config.baseUrl}>
                    {config.baseUrl}
                  </span>
                </div>
                <IconButton
                  icon={<IconEditOutline16 />}
                  tooltip={t('lmStudioEditConnection')}
                  disabled={opening}
                  onClick={() => void openEditor()}
                />
              </div>
              <div
                className={styles.lmStudioModelList}
                role="list"
                aria-label={t('lmStudioConfiguredModels')}
              >
                {config.models.map((profile) => (
                  <div className={styles.lmStudioModelItem} role="listitem" key={profile.model}>
                    <span className={styles.lmStudioModelName} title={profile.model}>
                      {profile.model}
                    </span>
                    <span className={styles.lmStudioModelBadge}>
                      {t('lmStudioModelContext', {
                        context: formatTokenCount(profile.contextWindow),
                      })}
                    </span>
                    <span
                      className={clsx(
                        styles.lmStudioModelBadge,
                        profile.supportsImages && styles.lmStudioModelBadgeFeatured
                      )}
                    >
                      {t(profile.supportsImages ? 'lmStudioImagesEnabled' : 'lmStudioTextOnly')}
                    </span>
                  </div>
                ))}
              </div>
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
        </SettingsCollapsibleRegion>
      </section>

      {editing ? (
        <Modal
          title={t('lmStudioConfigureTitle')}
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
              <span>{t('lmStudioServerAddress')}</span>
              <input
                type="url"
                spellCheck={false}
                value={baseUrl}
                placeholder="http://127.0.0.1:1234/v1"
                onChange={(event) => {
                  setBaseUrl(event.target.value)
                  setAvailableModels([])
                  setVisionModels([])
                }}
              />
              <small>{t('lmStudioServerAddressHint')}</small>
            </label>

            <div className={styles.lmStudioModelsHeader}>
              <div>
                <span>{t('lmStudioModels')}</span>
                <small>{t('lmStudioModelsHint', { max: MAX_LM_STUDIO_MODELS })}</small>
              </div>
              <Button
                variant="outlined"
                size="m"
                disabled={busy !== null || !baseUrl.trim()}
                onClick={() => void fetchModels()}
              >
                {t(busy === 'models' ? 'lmStudioReadingModels' : 'lmStudioReadModels')}
              </Button>
            </div>

            <div className={styles.lmStudioProfiles}>
              {profiles.map((profile, index) => (
                <div className={styles.lmStudioProfile} key={index}>
                  <div className={styles.lmStudioProfileHeader}>
                    <label>
                      <span>{t('lmStudioModelIndex', { index: index + 1 })}</span>
                      <input
                        type="text"
                        list="lm-studio-models"
                        spellCheck={false}
                        value={profile.model}
                        placeholder={t('lmStudioModelPlaceholder')}
                        onChange={(event) => changeModel(index, event.target.value)}
                      />
                    </label>
                    <IconButton
                      icon={<IconTrashOutline16 />}
                      tooltip={t('lmStudioRemoveModel')}
                      disabled={profiles.length <= 1 || busy !== null}
                      onClick={() => removeProfile(index)}
                    />
                  </div>
                  <div className={styles.lmStudioProfileSettings}>
                    <label>
                      <span>{t('lmStudioContextWindow')}</span>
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
                        <span>{t('lmStudioSupportsImages')}</span>
                        <small>{t('lmStudioSupportsImagesHint')}</small>
                      </div>
                      <Switch
                        checked={profile.supportsImages}
                        ariaLabel={t('lmStudioSupportsImagesForModel', {
                          model: profile.model || index + 1,
                        })}
                        onChange={(supportsImages) => updateProfile(index, { supportsImages })}
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
            <datalist id="lm-studio-models">
              {availableModels.map((model) => (
                <option key={model} value={model} />
              ))}
            </datalist>
            <Button
              variant="outlined"
              size="m"
              disabled={busy !== null || profiles.length >= MAX_LM_STUDIO_MODELS}
              onClick={addProfile}
            >
              {t('lmStudioAddModel')}
            </Button>

            <div className={styles.description}>{t('lmStudioTextOnlyHint')}</div>
            <div
              className={`${styles.lmStudioModalStatus} ${
                status?.tone === 'error' || (!status && showProfileValidation) ? styles.error : ''
              }`}
              role={
                status?.tone === 'error' || (!status && showProfileValidation) ? 'alert' : 'status'
              }
              aria-live="polite"
            >
              {status
                ? t(status.key, status.params)
                : showProfileValidation
                  ? t('lmStudioModelsInvalid')
                  : null}
            </div>
          </div>
        </Modal>
      ) : null}
    </>
  )
}
