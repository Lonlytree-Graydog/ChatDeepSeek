import assert from 'node:assert/strict'
import test from 'node:test'
import {
  DEFAULT_MEDIA_MODE_SHORTCUT,
  DEFAULT_VOICE_INPUT_SHORTCUT,
  decodeKeyboardShortcut,
  decodeVoiceInputShortcut,
  encodeKeyboardShortcut,
  formatKeyboardShortcut,
  isBareSpaceShortcut,
  keyboardShortcutFromEvent,
  matchesKeyboardShortcut,
  matchesKeyboardShortcutKey,
} from '../src/services/shortcuts.ts'

const event = (overrides = {}) => ({
  altKey: false,
  ctrlKey: false,
  key: '',
  metaKey: false,
  shiftKey: false,
  ...overrides,
})

test('records a modifier-only Ctrl+Alt shortcut', () => {
  assert.deepEqual(
    keyboardShortcutFromEvent(event({ altKey: true, ctrlKey: true, key: 'Alt' })),
    DEFAULT_MEDIA_MODE_SHORTCUT
  )
  assert.equal(formatKeyboardShortcut(DEFAULT_MEDIA_MODE_SHORTCUT), 'Ctrl + Alt')
})

test('matches modifier-only shortcuts only while a modifier key is pressed', () => {
  assert.equal(
    matchesKeyboardShortcut(
      event({ altKey: true, ctrlKey: true, key: 'Alt' }),
      DEFAULT_MEDIA_MODE_SHORTCUT
    ),
    true
  )
  assert.equal(
    matchesKeyboardShortcut(
      event({ altKey: true, ctrlKey: true, key: 'A' }),
      DEFAULT_MEDIA_MODE_SHORTCUT
    ),
    false
  )
})

test('records and matches a custom shortcut with a non-modifier key', () => {
  const shortcut = keyboardShortcutFromEvent(event({ altKey: true, ctrlKey: true, key: 'm' }))
  assert.deepEqual(shortcut, {
    alt: true,
    ctrl: true,
    key: 'M',
    meta: false,
    shift: false,
  })
  assert.equal(
    matchesKeyboardShortcut(event({ altKey: true, ctrlKey: true, key: 'M' }), shortcut),
    true
  )
  assert.equal(
    matchesKeyboardShortcut(event({ altKey: true, ctrlKey: true, key: 'N' }), shortcut),
    false
  )
})

test('rejects lone modifiers and plain keys, then falls back for invalid storage', () => {
  assert.equal(keyboardShortcutFromEvent(event({ ctrlKey: true, key: 'Control' })), null)
  assert.equal(keyboardShortcutFromEvent(event({ key: 'A' })), null)
  assert.deepEqual(decodeKeyboardShortcut('{bad json'), DEFAULT_MEDIA_MODE_SHORTCUT)
  assert.deepEqual(decodeKeyboardShortcut('{"ctrl":true}'), DEFAULT_MEDIA_MODE_SHORTCUT)
})

test('round-trips valid shortcut storage without sharing mutable defaults', () => {
  const custom = {
    alt: false,
    ctrl: true,
    key: 'Space',
    meta: false,
    shift: true,
  }
  assert.deepEqual(decodeKeyboardShortcut(encodeKeyboardShortcut(custom)), custom)
})

test('allows a plain key for the hold-to-talk shortcut', () => {
  const space = event({ key: ' ' })
  assert.equal(keyboardShortcutFromEvent(space), null)
  assert.deepEqual(keyboardShortcutFromEvent(space, { allowPlainKey: true }), {
    alt: false,
    ctrl: false,
    key: 'Space',
    meta: false,
    shift: false,
  })
  assert.deepEqual(decodeVoiceInputShortcut(null), DEFAULT_VOICE_INPUT_SHORTCUT)
  assert.equal(isBareSpaceShortcut(DEFAULT_VOICE_INPUT_SHORTCUT), true)
  assert.deepEqual(keyboardShortcutFromEvent(event({ key: 'a' }), { allowPlainKey: true }), {
    alt: false,
    ctrl: false,
    key: 'A',
    meta: false,
    shift: false,
  })
})

test('finishes a hold when the main key is released before its modifiers', () => {
  const shortcut = {
    alt: false,
    ctrl: true,
    key: 'Space',
    meta: false,
    shift: false,
  }
  assert.equal(matchesKeyboardShortcutKey(event({ key: ' ' }), shortcut), true)
  assert.equal(matchesKeyboardShortcutKey(event({ key: 'Control' }), shortcut), false)
})

test('accepts stored single-key voice shortcuts and rejects modifier-only values', () => {
  assert.deepEqual(
    decodeVoiceInputShortcut('{"alt":false,"ctrl":false,"key":"A","meta":false,"shift":false}'),
    {
      alt: false,
      ctrl: false,
      key: 'A',
      meta: false,
      shift: false,
    }
  )
  assert.deepEqual(
    decodeVoiceInputShortcut('{"alt":false,"ctrl":true,"key":null,"meta":false,"shift":false}'),
    DEFAULT_VOICE_INPUT_SHORTCUT
  )
  assert.equal(
    decodeVoiceInputShortcut('{"alt":true,"ctrl":false,"key":"Space","meta":false,"shift":false}')
      .alt,
    true
  )
})
