import clsx from 'clsx'
import { useRef, useState, type KeyboardEvent } from 'react'
import { useTranslate } from '../../i18n/index.js'
import {
  DEFAULT_MEDIA_MODE_SHORTCUT,
  formatKeyboardShortcut,
  isModifierKey,
  keyboardShortcutFromEvent,
  keyboardShortcutTokens,
  keyboardShortcutsEqual,
  type KeyboardShortcut,
} from '../../services/shortcuts.js'
import { setMediaModeShortcut, useSettings } from '../../services/settings.js'
import { Button } from '../base/Button.js'
import { IconKeyboardOutline16 } from '../base/icons.js'
import { showToast } from '../base/toastState.js'
import styles from './Settings.module.css'

const ShortcutKeys = ({ shortcut }: { shortcut: KeyboardShortcut }) => {
  const tokens = keyboardShortcutTokens(shortcut)
  return (
    <span className={styles.shortcutKeys}>
      {tokens.map((token, index) => (
        <span key={`${token}-${index}`} className={styles.shortcutTokenGroup}>
          {index > 0 ? (
            <span className={styles.shortcutPlus} aria-hidden>
              +
            </span>
          ) : null}
          <kbd className={styles.shortcutKey}>{token}</kbd>
        </span>
      ))}
    </span>
  )
}

const ShortcutRecorder = ({
  value,
  onChange,
}: {
  value: KeyboardShortcut
  onChange: (value: KeyboardShortcut) => void
}) => {
  const t = useTranslate()
  const [recording, setRecording] = useState(false)
  const [invalid, setInvalid] = useState(false)
  const pending = useRef<KeyboardShortcut | null>(null)
  const shortcutText = formatKeyboardShortcut(value)

  const stopRecording = () => {
    pending.current = null
    setRecording(false)
    setInvalid(false)
  }

  const commit = (shortcut: KeyboardShortcut) => {
    pending.current = null
    setRecording(false)
    setInvalid(false)
    onChange(shortcut)
    showToast({ key: 'settingsShortcutSaved' })
  }

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (!recording) {
      return
    }
    event.preventDefault()
    event.stopPropagation()
    if (event.key === 'Escape') {
      stopRecording()
      return
    }

    const candidate = keyboardShortcutFromEvent(event.nativeEvent)
    if (isModifierKey(event.key)) {
      pending.current = candidate
      setInvalid(false)
      return
    }

    pending.current = null
    if (candidate) {
      commit(candidate)
    } else {
      setInvalid(true)
    }
  }

  const onKeyUp = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (
      !recording ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      !pending.current
    ) {
      return
    }
    event.preventDefault()
    event.stopPropagation()
    commit(pending.current)
  }

  return (
    <button
      type="button"
      className={clsx(
        styles.shortcutRecorder,
        recording && styles.shortcutRecorderActive,
        invalid && styles.shortcutRecorderInvalid
      )}
      aria-label={
        recording
          ? t('settingsShortcutRecording')
          : t('settingsShortcutChange', { shortcut: shortcutText })
      }
      aria-pressed={recording}
      onClick={() => {
        if (recording) {
          stopRecording()
          return
        }
        pending.current = null
        setInvalid(false)
        setRecording(true)
      }}
      onBlur={stopRecording}
      onKeyDown={onKeyDown}
      onKeyUp={onKeyUp}
    >
      {recording ? (
        <span className={styles.shortcutRecordingText} aria-live="polite">
          {t(invalid ? 'settingsShortcutInvalid' : 'settingsShortcutRecording')}
        </span>
      ) : (
        <ShortcutKeys shortcut={value} />
      )}
    </button>
  )
}

export const ShortcutSettings = () => {
  const t = useTranslate()
  const shortcut = useSettings((state) => state.mediaModeShortcut)
  const isDefault = keyboardShortcutsEqual(shortcut, DEFAULT_MEDIA_MODE_SHORTCUT)

  return (
    <section className={styles.settingsGroup} aria-labelledby="settings-shortcuts-title">
      <div className={styles.settingsGroupHeader}>
        <div className={styles.settingsGroupText}>
          <h3 id="settings-shortcuts-title" className={styles.settingsGroupTitle}>
            {t('settingsShortcutsTitle')}
          </h3>
          <p className={styles.settingsGroupDescription}>{t('settingsShortcutsDescription')}</p>
        </div>
        <div className={styles.settingsProviderBadge}>
          <IconKeyboardOutline16 />
          <span>{t('settingsShortcutsLocal')}</span>
        </div>
      </div>
      <div className={clsx(styles.cell, styles.row, styles.shortcutCell)}>
        <div className={styles.text}>
          <div className={styles.label}>{t('settingsShortcutCycleMediaMode')}</div>
          <div className={styles.description}>{t('settingsShortcutCycleMediaModeDescription')}</div>
        </div>
        <div className={styles.shortcutActions}>
          {!isDefault ? (
            <Button
              variant="outlined"
              size="m"
              className={styles.shortcutReset}
              onClick={() => {
                setMediaModeShortcut(DEFAULT_MEDIA_MODE_SHORTCUT)
                showToast({ key: 'settingsShortcutSaved' })
              }}
            >
              {t('settingsShortcutReset')}
            </Button>
          ) : null}
          <ShortcutRecorder value={shortcut} onChange={setMediaModeShortcut} />
        </div>
      </div>
    </section>
  )
}
