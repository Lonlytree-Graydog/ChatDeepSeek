import type { KeyboardShortcut } from '../../services/shortcuts.js'

export const VOICE_INPUT_HOLD_DELAY_MS = 350

const INTERACTIVE_TAGS = new Set(['A', 'BUTTON', 'INPUT', 'SELECT', 'SUMMARY', 'TEXTAREA'])
const INTERACTIVE_ROLES = new Set([
  'button',
  'checkbox',
  'combobox',
  'link',
  'menuitem',
  'option',
  'radio',
  'switch',
  'tab',
  'textbox',
])

const isBareSpaceShortcut = (shortcut: KeyboardShortcut) =>
  shortcut.key === 'Space' && !shortcut.alt && !shortcut.ctrl && !shortcut.meta && !shortcut.shift

type ShortcutTarget = EventTarget & {
  getAttribute?: (name: string) => string | null
  isContentEditable?: boolean
  tagName?: string
}

/**
 * A bare Space must remain usable as text and as a control activation key.
 * The chat textarea gets special handling so a short press still inserts a
 * space and only a long press becomes voice capture.
 */
export const plainShortcutTarget = (
  target: EventTarget | null,
  chatTextarea: HTMLElement | null
): 'chat-textarea' | 'handle' | 'ignore' => {
  if (target === chatTextarea) {
    return 'chat-textarea'
  }
  if (!target) {
    return 'handle'
  }
  const element = target as ShortcutTarget
  const tagName = typeof element.tagName === 'string' ? element.tagName.toUpperCase() : ''
  const role = element.getAttribute?.('role')?.toLowerCase() ?? ''
  if (element.isContentEditable || INTERACTIVE_TAGS.has(tagName) || INTERACTIVE_ROLES.has(role)) {
    return 'ignore'
  }
  return 'handle'
}

export const voiceShortcutTarget = ({
  shortcut,
  target,
  chatTextarea,
}: {
  shortcut: KeyboardShortcut
  target: EventTarget | null
  chatTextarea: HTMLElement | null
}) => (isBareSpaceShortcut(shortcut) ? plainShortcutTarget(target, chatTextarea) : 'handle')
