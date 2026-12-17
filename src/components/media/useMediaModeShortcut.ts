import { useEffect } from 'react'
import { useTranslate, type TranslationKey } from '../../i18n/index.js'
import { useSettings } from '../../services/settings.js'
import { matchesKeyboardShortcut } from '../../services/shortcuts.js'
import { showToast } from '../base/toastState.js'
import { useSettingsDialog } from '../settings/settingsDialogState.js'
import { nextComposerMode, type ComposerMode } from './mediaModes.js'
import { setComposerMode, useMediaComposer } from './mediaState.js'

const MODE_LABEL_KEYS: Record<ComposerMode, TranslationKey> = {
  audio: 'composerAudio',
  chat: 'composerChat',
  image: 'composerImage',
  video: 'composerVideo',
}

/** Cycles the composer mode and prevents a held shortcut from racing through modes. */
export const useMediaModeShortcut = () => {
  const t = useTranslate()
  const shortcut = useSettings((state) => state.mediaModeShortcut)
  const voiceInputShortcut = useSettings((state) => state.voiceInputShortcut)

  useEffect(() => {
    let latched = false

    const reset = () => {
      latched = false
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.repeat ||
        event.isComposing ||
        latched ||
        useSettingsDialog.getState().open ||
        matchesKeyboardShortcut(event, voiceInputShortcut) ||
        !matchesKeyboardShortcut(event, shortcut)
      ) {
        return
      }
      event.preventDefault()
      latched = true
      const mode = nextComposerMode(useMediaComposer.getState().mode)
      setComposerMode(mode)
      showToast({
        key: 'shortcutModeSwitched',
        params: {
          mode: t(MODE_LABEL_KEYS[mode]),
        },
      })
    }
    const onKeyUp = (event: KeyboardEvent) => {
      if (!event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
        reset()
      }
    }

    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', reset)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', reset)
    }
  }, [shortcut, t, voiceInputShortcut])
}
