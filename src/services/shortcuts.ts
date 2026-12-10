export type KeyboardShortcut = Readonly<{
  alt: boolean
  ctrl: boolean
  key: string | null
  meta: boolean
  shift: boolean
}>

type ShortcutEvent = Pick<KeyboardEvent, 'altKey' | 'ctrlKey' | 'key' | 'metaKey' | 'shiftKey'>

const MODIFIER_KEYS = new Set(['Alt', 'AltGraph', 'Control', 'Meta', 'Shift'])

const KEY_LABELS: Record<string, string> = {
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
  ArrowUp: '↑',
  Backspace: 'Backspace',
  Delete: 'Delete',
  Enter: 'Enter',
  Escape: 'Esc',
  PageDown: 'PgDn',
  PageUp: 'PgUp',
  Space: 'Space',
  Tab: 'Tab',
}

export const DEFAULT_MEDIA_MODE_SHORTCUT: KeyboardShortcut = Object.freeze({
  alt: true,
  ctrl: true,
  key: null,
  meta: false,
  shift: false,
})

export const isModifierKey = (key: string): boolean => MODIFIER_KEYS.has(key)

const normalizeKey = (key: string): string => {
  if (key === ' ' || key === 'Spacebar') {
    return 'Space'
  }
  return key.length === 1 ? key.toUpperCase() : key
}

const modifierCount = (shortcut: KeyboardShortcut): number =>
  Number(shortcut.ctrl) + Number(shortcut.alt) + Number(shortcut.shift) + Number(shortcut.meta)

export const isKeyboardShortcut = (value: unknown): value is KeyboardShortcut => {
  if (typeof value !== 'object' || value === null) {
    return false
  }
  const candidate = value as Partial<KeyboardShortcut>
  if (
    typeof candidate.alt !== 'boolean' ||
    typeof candidate.ctrl !== 'boolean' ||
    typeof candidate.meta !== 'boolean' ||
    typeof candidate.shift !== 'boolean' ||
    !(candidate.key === null || typeof candidate.key === 'string')
  ) {
    return false
  }
  if (candidate.key !== null) {
    if (candidate.key.length === 0 || candidate.key.length > 32 || isModifierKey(candidate.key)) {
      return false
    }
  }
  const shortcut = candidate as KeyboardShortcut
  return modifierCount(shortcut) > 0 && modifierCount(shortcut) + Number(shortcut.key !== null) >= 2
}

/** Records the current chord. A lone modifier or plain key is not a valid shortcut. */
export const keyboardShortcutFromEvent = (event: ShortcutEvent): KeyboardShortcut | null => {
  const candidate: KeyboardShortcut = {
    alt: event.altKey,
    ctrl: event.ctrlKey,
    key: isModifierKey(event.key) ? null : normalizeKey(event.key),
    meta: event.metaKey,
    shift: event.shiftKey,
  }
  return isKeyboardShortcut(candidate) ? candidate : null
}

export const matchesKeyboardShortcut = (
  event: ShortcutEvent,
  shortcut: KeyboardShortcut
): boolean => {
  if (
    event.altKey !== shortcut.alt ||
    event.ctrlKey !== shortcut.ctrl ||
    event.metaKey !== shortcut.meta ||
    event.shiftKey !== shortcut.shift
  ) {
    return false
  }
  const key = isModifierKey(event.key) ? null : normalizeKey(event.key)
  return key === shortcut.key
}

export const keyboardShortcutTokens = (shortcut: KeyboardShortcut): string[] => {
  const tokens: string[] = []
  if (shortcut.ctrl) {
    tokens.push('Ctrl')
  }
  if (shortcut.alt) {
    tokens.push('Alt')
  }
  if (shortcut.shift) {
    tokens.push('Shift')
  }
  if (shortcut.meta) {
    tokens.push('Meta')
  }
  if (shortcut.key) {
    tokens.push(KEY_LABELS[shortcut.key] ?? shortcut.key)
  }
  return tokens
}

export const formatKeyboardShortcut = (shortcut: KeyboardShortcut): string =>
  keyboardShortcutTokens(shortcut).join(' + ')

export const keyboardShortcutsEqual = (left: KeyboardShortcut, right: KeyboardShortcut): boolean =>
  left.alt === right.alt &&
  left.ctrl === right.ctrl &&
  left.key === right.key &&
  left.meta === right.meta &&
  left.shift === right.shift

export const decodeKeyboardShortcut = (value: string | null): KeyboardShortcut => {
  if (!value) {
    return DEFAULT_MEDIA_MODE_SHORTCUT
  }
  try {
    const parsed: unknown = JSON.parse(value)
    return isKeyboardShortcut(parsed) ? parsed : DEFAULT_MEDIA_MODE_SHORTCUT
  } catch {
    return DEFAULT_MEDIA_MODE_SHORTCUT
  }
}

export const encodeKeyboardShortcut = (shortcut: KeyboardShortcut): string =>
  JSON.stringify(shortcut)
