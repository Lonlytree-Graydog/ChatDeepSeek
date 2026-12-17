import clsx from 'clsx'
import { useRef, useState, type KeyboardEvent } from 'react'
import { useTranslate, type TranslationKey } from '../../i18n/index.js'
import {
  DEFAULT_MEDIA_MODE_SHORTCUT,
  DEFAULT_VOICE_INPUT_SHORTCUT,
  formatKeyboardShortcut,
  isModifierKey,
  keyboardShortcutFromEvent,
  keyboardShortcutTokens,
  keyboardShortcutsEqual,
  type KeyboardShortcut,
} from '../../services/shortcuts.js'
import {
  setMediaModeShortcut,
  setVoiceInputShortcut,
  useSettings,
} from '../../services/settings.js'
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

const StaticShortcutKeys = ({ keys }: { keys: string[] }) => (
  <span className={styles.shortcutKeys}>
    {keys.map((key, index) => (
      <span key={`${key}-${index}`} className={styles.shortcutTokenGroup}>
        {index > 0 ? (
          <span className={styles.shortcutPlus} aria-hidden>
            +
          </span>
        ) : null}
        <kbd className={styles.shortcutKey}>{key}</kbd>
      </span>
    ))}
  </span>
)

const ShortcutRecorder = ({
  value,
  onChange,
  allowBareSpace = false,
  accept = () => true,
  invalidMessage,
}: {
  value: KeyboardShortcut
  onChange: (value: KeyboardShortcut) => void
  allowBareSpace?: boolean
  accept?: (value: KeyboardShortcut) => boolean
  invalidMessage: TranslationKey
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

    const candidate = keyboardShortcutFromEvent(event.nativeEvent, { allowBareSpace })
    if (isModifierKey(event.key)) {
      pending.current = candidate
      setInvalid(false)
      return
    }

    pending.current = null
    if (candidate && accept(candidate)) {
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
          {t(invalid ? invalidMessage : 'settingsShortcutRecording')}
        </span>
      ) : (
        <ShortcutKeys shortcut={value} />
      )}
    </button>
  )
}

const ShortcutSettingRow = ({
  allowBareSpace,
  defaultValue,
  description,
  invalidMessage,
  label,
  onChange,
  otherShortcut,
  value,
}: {
  allowBareSpace?: boolean
  defaultValue: KeyboardShortcut
  description: string
  invalidMessage: TranslationKey
  label: string
  onChange: (value: KeyboardShortcut) => void
  otherShortcut: KeyboardShortcut
  value: KeyboardShortcut
}) => {
  const t = useTranslate()
  const isDefault = keyboardShortcutsEqual(value, defaultValue)
  return (
    <div className={clsx(styles.cell, styles.row, styles.shortcutCell)}>
      <div className={styles.text}>
        <div className={styles.label}>{label}</div>
        <div className={styles.description}>{description}</div>
      </div>
      <div className={styles.shortcutActions}>
        {!isDefault ? (
          <Button
            variant="outlined"
            size="m"
            className={styles.shortcutReset}
            onClick={() => {
              onChange(defaultValue)
              showToast({ key: 'settingsShortcutSaved' })
            }}
          >
            {t('settingsShortcutReset')}
          </Button>
        ) : null}
        <ShortcutRecorder
          value={value}
          allowBareSpace={allowBareSpace}
          accept={(candidate) => !keyboardShortcutsEqual(candidate, otherShortcut)}
          invalidMessage={invalidMessage}
          onChange={onChange}
        />
      </div>
    </div>
  )
}

export const ShortcutSettings = () => {
  const t = useTranslate()
  const mediaModeShortcut = useSettings((state) => state.mediaModeShortcut)
  const voiceInputShortcut = useSettings((state) => state.voiceInputShortcut)
  const referenceShortcuts = [
    { keys: ['Ctrl', 'K'], action: t('settingsShortcutSearchChats') },
    { keys: ['Enter'], action: t('settingsShortcutSendMessage') },
    { keys: ['Shift', 'Enter'], action: t('settingsShortcutNewLine') },
    { keys: ['Esc'], action: t('settingsShortcutDismiss') },
  ]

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
      <ShortcutSettingRow
        label={t('settingsShortcutCycleMediaMode')}
        description={t('settingsShortcutCycleMediaModeDescription')}
        value={mediaModeShortcut}
        defaultValue={DEFAULT_MEDIA_MODE_SHORTCUT}
        otherShortcut={voiceInputShortcut}
        invalidMessage="settingsShortcutInvalid"
        onChange={setMediaModeShortcut}
      />
      <ShortcutSettingRow
        label={t('settingsShortcutHoldVoiceInput')}
        description={t('settingsShortcutHoldVoiceInputDescription')}
        value={voiceInputShortcut}
        defaultValue={DEFAULT_VOICE_INPUT_SHORTCUT}
        otherShortcut={mediaModeShortcut}
        allowBareSpace
        invalidMessage="settingsVoiceShortcutInvalid"
        onChange={setVoiceInputShortcut}
      />
      <div className={styles.shortcutReference} aria-labelledby="settings-shortcut-reference">
        <div className={styles.shortcutReferenceHeader}>
          <h4 id="settings-shortcut-reference">{t('settingsShortcutReferenceTitle')}</h4>
          <p>{t('settingsShortcutReferenceDescription')}</p>
        </div>
        <div className={styles.shortcutReferenceGrid}>
          {referenceShortcuts.map(({ keys, action }, index) => (
            <div key={`${action}-${index}`} className={styles.shortcutReferenceRow}>
              <span>{action}</span>
              <StaticShortcutKeys keys={keys} />
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
