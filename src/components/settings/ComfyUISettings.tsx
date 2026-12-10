import { useEffect, useRef, useState } from 'react'
import { ApiError } from '../../services/api/client.js'
import {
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
import { IconTrashOutline16 } from '../base/icons.js'
import styles from './Settings.module.css'

const workflowName = (fileName: string) => fileName.replace(/\.json$/i, '').trim()

export const ComfyUISettings = () => {
  const t = useTranslate()
  const baseUrl = useComfyUI((state) => state.baseUrl)
  const workflows = useComfyUI((state) => state.workflows)
  const [draftBaseUrl, setDraftBaseUrl] = useState(DEFAULT_COMFYUI_BASE_URL)
  const [busy, setBusy] = useState<'save' | 'import' | 'delete' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)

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

  const saveBaseUrl = async () => {
    if (busy) {
      return
    }
    setBusy('save')
    setError(null)
    try {
      const config = await saveComfyUIBaseUrl(draftBaseUrl.trim())
      setDraftBaseUrl(config.baseUrl)
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : t('mediaComfyUISaveFailed'))
    } finally {
      setBusy(null)
    }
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

  return (
    <div className={styles.comfyUISettings}>
      <div className={styles.mediaProviderHeader}>
        <div>
          <h3 id="settings-comfyui-title" className={styles.settingsGroupTitle}>
            {t('mediaComfyUITitle')}
          </h3>
          <p className={styles.settingsGroupDescription}>{t('mediaComfyUIDescription')}</p>
        </div>
        <span className={styles.comfyUIBadge}>{t('mediaComfyUIOnlyTextToImage')}</span>
      </div>

      <div className={styles.comfyUIForm}>
        <div className={styles.comfyUIUrlField}>
          <label htmlFor="settings-comfyui-base-url">{t('mediaComfyUIBaseUrl')}</label>
          <div className={styles.comfyUIUrlRow}>
            <input
              id="settings-comfyui-base-url"
              value={draftBaseUrl}
              placeholder={DEFAULT_COMFYUI_BASE_URL}
              spellCheck={false}
              onChange={(event) => setDraftBaseUrl(event.target.value)}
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
