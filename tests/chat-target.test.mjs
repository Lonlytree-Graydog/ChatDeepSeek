import assert from 'node:assert/strict'
import test from 'node:test'
import { decodeStoredChatTarget, encodeChatTarget } from '../src/services/chat/targets.ts'

test('round-trips the remembered LM Studio model selection', () => {
  const target = {
    provider: 'lmStudio',
    model: 'local/reasoning-model',
    contextWindow: 16_384,
    supportsImages: true,
  }
  assert.deepEqual(decodeStoredChatTarget(encodeChatTarget(target)), target)
})

test('falls back to DeepSeek only when the remembered target is absent or invalid', () => {
  assert.deepEqual(decodeStoredChatTarget(null), {
    provider: 'deepseek',
    model: 'deepseek-flash',
  })
  assert.deepEqual(decodeStoredChatTarget('{"provider":"lmStudio","model":"x"}'), {
    provider: 'deepseek',
    model: 'deepseek-flash',
  })
  assert.deepEqual(decodeStoredChatTarget('not-json'), {
    provider: 'deepseek',
    model: 'deepseek-flash',
  })
})
