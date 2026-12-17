import { useEffect, useRef } from 'react'
import {
  isBareSpaceShortcut,
  matchesKeyboardShortcut,
  matchesKeyboardShortcutKey,
} from '../../services/shortcuts.js'
import { useSettings } from '../../services/settings.js'
import { useSettingsDialog } from '../settings/settingsDialogState.js'
import { voiceShortcutTarget, VOICE_INPUT_HOLD_DELAY_MS } from './voiceInputShortcut.js'

type VoiceShortcutActions = {
  cancel: () => void
  getChatTextarea: () => HTMLTextAreaElement | null
  insertSpace: () => void
  start: () => boolean
  stop: () => void
}

/**
 * In-app hold-to-talk shortcut. A plain Space keeps normal text-entry
 * behavior: a short press inserts one space in the chat composer, while a
 * long press starts recording until release.
 */
export const useVoiceInputShortcut = (actions: VoiceShortcutActions) => {
  const shortcut = useSettings((state) => state.voiceInputShortcut)
  const actionsRef = useRef(actions)
  actionsRef.current = actions

  useEffect(() => {
    let mode: 'idle' | 'held' | 'pending-space' = 'idle'
    let holdTimer: ReturnType<typeof setTimeout> | undefined

    const clearHoldTimer = () => {
      if (holdTimer !== undefined) {
        clearTimeout(holdTimer)
        holdTimer = undefined
      }
    }
    const cancelHeld = () => {
      clearHoldTimer()
      if (mode === 'held') {
        actionsRef.current.cancel()
      }
      mode = 'idle'
    }
    const beginHold = () => {
      if (!actionsRef.current.start()) {
        mode = 'idle'
        return
      }
      mode = 'held'
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        useSettingsDialog.getState().open ||
        document.querySelector('[role="dialog"][aria-modal="true"]') ||
        !matchesKeyboardShortcut(event, shortcut)
      ) {
        return
      }
      if (event.repeat) {
        if (mode !== 'idle') {
          event.preventDefault()
          event.stopPropagation()
        }
        return
      }

      const behavior = voiceShortcutTarget({
        shortcut,
        target: event.target,
        chatTextarea: actionsRef.current.getChatTextarea(),
      })
      if (behavior === 'ignore') {
        return
      }
      if (behavior === 'chat-textarea' && isBareSpaceShortcut(shortcut)) {
        event.preventDefault()
        event.stopPropagation()
        mode = 'pending-space'
        holdTimer = setTimeout(() => {
          holdTimer = undefined
          if (mode === 'pending-space') {
            beginHold()
          }
        }, VOICE_INPUT_HOLD_DELAY_MS)
        return
      }

      if (!actionsRef.current.start()) {
        return
      }
      event.preventDefault()
      event.stopPropagation()
      mode = 'held'
    }

    const onKeyUp = (event: KeyboardEvent) => {
      if (event.isComposing || !matchesKeyboardShortcutKey(event, shortcut) || mode === 'idle') {
        return
      }
      event.preventDefault()
      event.stopPropagation()
      if (mode === 'pending-space') {
        clearHoldTimer()
        mode = 'idle'
        actionsRef.current.insertSpace()
        return
      }
      mode = 'idle'
      actionsRef.current.stop()
    }

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        cancelHeld()
      }
    }

    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', cancelHeld)
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => {
      cancelHeld()
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', cancelHeld)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [shortcut])
}
