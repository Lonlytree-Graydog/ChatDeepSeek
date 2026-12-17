import assert from 'node:assert/strict'
import test from 'node:test'
import { canStartVoiceInput } from '../src/components/chatInput/voiceInputPolicy.ts'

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
})
