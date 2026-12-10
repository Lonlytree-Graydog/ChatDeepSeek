import clsx from 'clsx'
import { useEffect, useRef, useState } from 'react'
import { ApiError } from '../../services/api/client.js'
import {
  checkComfyUIConnection,
  DEFAULT_COMFYUI_BASE_URL,
  deleteComfyUIWorkflow,
  importComfyUIWorkflow,
  loadComfyUIConfig,
  saveComfyUIBaseUrl,
  useComfyUI,
} from '../../services/api/comfyui.js'
import { useTranslate } from '../../i18n/index.js'
import { Button } from '../base/Button.js'
import { IconButton } from '../base/IconButton.js'
import { IconEditOutline16, IconTrashOutline16 } from '../base/icons.js'
import styles from './Settings.module.css'

const workflowName = (fileName: string) => fileName.replace(/\.json$/i, '').trim()

export const ComfyUISettings = () => {
  const t = useTranslate()
  const baseUrl = useComfyUI((state) => state.baseUrl)
  const workflows = useComfyUI((state) => state.workflows)
  const loaded = useComfyUI((state) => state.loaded)
  const connectionStatus = useComfyUI((state) => state.connectionStatus)
  const connectionError = useComfyUI((state) => state.connectionError)
  const [draftBaseUrl, setDraftBaseUrl] = useState(DEFAULT_COMFYUI_BASE_URL)
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState<'save' | 'import' | 'delete' | null>(null)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const urlInput = useRef<HTMLInputElement>(null)
  const savedTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    void loadComfyUIConfig()
      .then((config) => setDraftBaseUrl(config.baseUrl))
      .catch((cause) => {
        setError(cause instanceof Error ? cause.message : t('mediaComfyUILoadFailed'))
      })
  }, [t])

  useEffect(() => {
    setDraftBaseUrl(baseUrl)
  }, [baseUrl])

  useEffect(() => {
    if (loaded) {
      void checkComfyUIConnection()
    }
  }, [baseUrl, loaded])

  useEffect(() => {
    const interval = setInterval(() => {
      if (useComfyUI.getState().loaded) {
        void checkComfyUIConnection()
      }
    }, 15_000)
    return () => clearInterval(interval)
  }, [])

  useEffect(
    () => () => {
      if (savedTimer.current) {
        clearTimeout(savedTimer.current)
      }
    },
    []
  )

  useEffect(() => {
    if (editing) {
      urlInput.current?.focus()
      urlInput.current?.select()
    }
  }, [editing])

  const clearSaved = () => {
    if (savedTimer.current) {
      clearTimeout(savedTimer.current)
      savedTimer.current = null
    }
    setSaved(false)
  }

  const editBaseUrl = (value: string) => {
    clearSaved()
    setDraftBaseUrl(value)
  }

  const showSaved = () => {
    if (savedTimer.current) {
      clearTimeout(savedTimer.current)
    }
    setSaved(true)
    savedTimer.current = setTimeout(() => {
      savedTimer.current = null
      setSaved(false)
    }, 2_000)
  }

  const saveBaseUrl = async () => {
    if (busy) {
      return
    }
    setBusy('save')
    setError(null)
    try {
      const config = await saveComfyUIBaseUrl(draftBaseUrl.trim())
      setDraftBaseUrl(config.baseUrl)
      setEditing(false)
      showSaved()
      void checkComfyUIConnection()
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : t('mediaComfyUISaveFailed'))
    } finally {
      setBusy(null)
    }
  }

  const startEditing = () => {
    clearSaved()
    setDraftBaseUrl(baseUrl)
    setEditing(true)
  }

  const cancelEditing = () => {
    clearSaved()
    setDraftBaseUrl(baseUrl)
    setEditing(false)
  }

  const importWorkflow = async (file: File) => {
    setBusy('import')
    setError(null)
    try {
      const parsed: unknown = JSON.parse(await file.text())
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
        throw new SyntaxError(t('mediaComfyUIInvalidWorkflow'))
      }
      const config = await importComfyUIWorkflow(
        workflowName(file.name),
        parsed as Record<string, unknown>,
        draftBaseUrl.trim()
      )
      setDraftBaseUrl(config.baseUrl)
      void checkComfyUIConnection()
    } catch (cause) {
      setError(
        cause instanceof ApiError
          ? cause.message
          : cause instanceof SyntaxError
            ? t('mediaComfyUIInvalidWorkflow')
            : t('mediaComfyUIImportFailed')
      )
    } finally {
      setBusy(null)
    }
  }

  const removeWorkflow = async (id: string) => {
    if (busy) {
      return
    }
    setBusy('delete')
    setError(null)
    try {
      const config = await deleteComfyUIWorkflow(id)
      setDraftBaseUrl(config.baseUrl)
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : t('mediaComfyUIDeleteFailed'))
    } finally {
      setBusy(null)
    }
  }

  const connectionLabel =
    connectionStatus === 'connected'
      ? t('mediaComfyUIConnectionConnected')
      : connectionStatus === 'disconnected'
        ? t('mediaComfyUIConnectionDisconnected')
        : connectionStatus === 'checking'
          ? t('mediaComfyUIConnectionChecking')
          : t('mediaComfyUIConnectionIdle')
  const connectionTitle =
    connectionStatus === 'connected'
      ? t('mediaComfyUIConnectionConnectedDetail', { url: baseUrl })
      : connectionStatus === 'disconnected'
        ? connectionError || t('mediaComfyUIConnectionDisconnectedDetail', { url: baseUrl })
        : connectionStatus === 'checking'
          ? t('mediaComfyUIConnectionCheckingDetail', { url: baseUrl })
          : t('mediaComfyUIConnectionIdleDetail')

  return (
    <div className={styles.comfyUISettings}>
      <div className={styles.mediaProviderHeader}>
        <div>
          <div className={styles.comfyUITitleRow}>
            <h3 id="settings-comfyui-title" className={styles.settingsGroupTitle}>
              {t('mediaComfyUITitle')}
            </h3>
            <span
              className={clsx(
                styles.comfyUIStatus,
                connectionStatus === 'connected' && styles.comfyUIStatusConnected,
                connectionStatus === 'disconnected' && styles.comfyUIStatusDisconnected,
                connectionStatus === 'checking' && styles.comfyUIStatusChecking
              )}
              role="status"
              aria-live="polite"
              aria-label={connectionTitle}
              title={connectionTitle}
            >
              <span className={styles.comfyUIStatusDot} aria-hidden />
              {connectionLabel}
            </span>
          </div>
          <p className={styles.settingsGroupDescription}>{t('mediaComfyUIDescription')}</p>
        </div>
        <span className={styles.comfyUIBadge}>{t('mediaComfyUIOnlyTextToImage')}</span>
      </div>

      <div className={styles.comfyUIForm}>
        <div className={styles.comfyUIUrlField}>
          <label htmlFor="settings-comfyui-base-url">{t('mediaComfyUIBaseUrl')}</label>
          {editing ? (
            <div className={styles.comfyUIUrlRow}>
              <input
                ref={urlInput}
                id="settings-comfyui-base-url"
                value={draftBaseUrl}
                placeholder={DEFAULT_COMFYUI_BASE_URL}
                spellCheck={false}
                onChange={(event) => editBaseUrl(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                    if (!busy && draftBaseUrl.trim()) {
                      void saveBaseUrl()
                    }
                  } else if (event.key === 'Escape') {
                    cancelEditing()
                  }
                }}
              />
              <Button
                variant="outlined"
                size="m"
                disabled={busy !== null || !draftBaseUrl.trim()}
                onClick={() => void saveBaseUrl()}
              >
                {busy === 'save' ? t('saving') : t('save')}
              </Button>
            </div>
          ) : (
            <div className={styles.comfyUIUrlSaved}>
              <span className={styles.comfyUIUrlValue} title={baseUrl}>
                {baseUrl}
              </span>
              {saved ? <span className={styles.comfyUISaved}>{t('mediaComfyUISaved')}</span> : null}
              <IconButton
                icon={<IconEditOutline16 />}
                tooltip={t('edit')}
                disabled={busy !== null}
                onClick={startEditing}
              />
            </div>
          )}
        </div>
        <div className={styles.comfyUIWorkflowActions}>
          <div>
            <span>{t('mediaComfyUIWorkflows')}</span>
            <small>{t('mediaComfyUIWorkflowHint')}</small>
          </div>
          <Button
            variant="outlined"
            size="m"
            disabled={busy !== null || !draftBaseUrl.trim()}
            onClick={() => fileInput.current?.click()}
          >
            {busy === 'import' ? t('saving') : t('mediaComfyUIImportWorkflow')}
          </Button>
          <input
            ref={fileInput}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0]
              event.target.value = ''
              if (file) {
                void importWorkflow(file)
              }
            }}
          />
        </div>
      </div>

      <div className={styles.description}>{t('mediaComfyUIWorkflowPlaceholders')}</div>
      {error ? <div className={styles.error}>{error}</div> : null}
      {workflows.length === 0 ? (
        <div className={styles.mediaProviderEmpty}>{t('mediaComfyUIEmpty')}</div>
      ) : (
        workflows.map((workflow) => (
          <div key={workflow.id} className={styles.mediaProviderRow}>
            <div className={styles.mediaProviderInfo}>
              <div className={styles.mediaProviderName}>{workflow.name}</div>
              <div className={styles.mediaProviderMeta}>{t('mediaComfyUIWorkflowMeta')}</div>
            </div>
            <div className={styles.mediaProviderActions}>
              <IconButton
                icon={<IconTrashOutline16 />}
                tooltip={t('delete')}
                disabled={busy !== null}
                onClick={() => void removeWorkflow(workflow.id)}
              />
            </div>
          </div>
        ))
      )}
    </div>
  )
}
