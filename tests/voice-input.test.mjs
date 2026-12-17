import assert from 'node:assert/strict'
import test from 'node:test'
import { canStartVoiceInput } from '../src/components/chatInput/voiceInputPolicy.ts'
import { voiceShortcutTarget } from '../src/components/chatInput/voiceInputShortcut.ts'

test('local speech input does not require a DeepSeek API key', () => {
  assert.equal(
    canStartVoiceInput({
      provider: 'capsWriter',
      apiKeyConfigured: false,
      importingHistory: false,
    }),
    true
  )
  assert.equal(
    canStartVoiceInput({
      provider: 'capsWriter',
      apiKeyConfigured: false,
      importingHistory: true,
    }),
    false
  )
  assert.equal(
    canStartVoiceInput({
      provider: 'deepseek',
      apiKeyConfigured: true,
      importingHistory: false,
    }),
    true
  )
  assert.equal(
    canStartVoiceInput({
      provider: 'deepseek',
      apiKeyConfigured: false,
      importingHistory: false,
    }),
    false
  )
  assert.equal(
    canStartVoiceInput({
      provider: 'openAICompatible',
      apiKeyConfigured: false,
      openAICompatibleApiKeyConfigured: true,
      importingHistory: false,
    }),
    true
  )
  assert.equal(
    canStartVoiceInput({
      provider: 'openAICompatible',
      apiKeyConfigured: true,
      openAICompatibleApiKeyConfigured: false,
      importingHistory: false,
    }),
    false
  )
})

test('a bare Space preserves text entry and control activation', () => {
  const shortcut = {
    alt: false,
    ctrl: false,
    key: 'Space',
    meta: false,
    shift: false,
  }
  const textarea = { tagName: 'TEXTAREA' }
  assert.equal(
    voiceShortcutTarget({ shortcut, target: textarea, chatTextarea: textarea }),
    'chat-textarea'
  )
  assert.equal(
    voiceShortcutTarget({ shortcut, target: { tagName: 'INPUT' }, chatTextarea: textarea }),
    'ignore'
  )
  assert.equal(
    voiceShortcutTarget({
      shortcut,
      target: {
        getAttribute: (name) => (name === 'role' ? 'button' : null),
        tagName: 'SPAN',
      },
      chatTextarea: textarea,
    }),
    'ignore'
  )
  assert.equal(voiceShortcutTarget({ shortcut, target: null, chatTextarea: textarea }), 'handle')
})

test('a modified hold shortcut works while the composer has focus', () => {
  assert.equal(
    voiceShortcutTarget({
      shortcut: {
        alt: false,
        ctrl: true,
        key: 'Space',
        meta: false,
        shift: false,
      },
      target: { tagName: 'TEXTAREA' },
      chatTextarea: { tagName: 'TEXTAREA' },
    }),
    'handle'
  )
})

test('other single-key hold shortcuts ignore text entry but work outside it', () => {
  const shortcut = {
    alt: false,
    ctrl: false,
    key: 'A',
    meta: false,
    shift: false,
  }
  const textarea = { tagName: 'TEXTAREA' }
  assert.equal(
    voiceShortcutTarget({ shortcut, target: textarea, chatTextarea: textarea }),
    'ignore'
  )
  assert.equal(
    voiceShortcutTarget({ shortcut, target: { tagName: 'INPUT' }, chatTextarea: textarea }),
    'ignore'
  )
  assert.equal(voiceShortcutTarget({ shortcut, target: null, chatTextarea: textarea }), 'handle')
})
