import assert from 'node:assert/strict'
import test from 'node:test'
import { hasConfiguredTextChatProvider } from '../src/services/chat/providers.ts'

test('requires at least one configured text-chat provider at startup', () => {
  assert.equal(
    hasConfiguredTextChatProvider({
      apiKeyConfigured: false,
      lmStudioConfigured: false,
    }),
    false
  )
  assert.equal(
    hasConfiguredTextChatProvider({
      apiKeyConfigured: false,
      lmStudioConfigured: true,
    }),
    true
  )
  assert.equal(
    hasConfiguredTextChatProvider({
      apiKeyConfigured: true,
      lmStudioConfigured: false,
    }),
    true
  )
  assert.equal(
    hasConfiguredTextChatProvider({
      apiKeyConfigured: false,
      lmStudioConfigured: false,
      strataConfigured: true,
    }),
    true
  )
})
