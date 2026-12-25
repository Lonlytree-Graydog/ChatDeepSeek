import assert from 'node:assert/strict'
import test from 'node:test'
import {
  DEEPSEEK_CHAT_MODELS,
  decodeStoredChatTarget,
  encodeChatTarget,
  getChatTargetSupportsImages,
  getUnsupportedDeepSeekModelCapabilities,
} from '../src/services/chat/targets.ts'

test('exposes both DeepSeek models with their image-input capabilities', () => {
  assert.deepEqual(DEEPSEEK_CHAT_MODELS, [
    {
      model: 'deepseek-flash',
      labelKey: 'chatModelDeepSeekFlash',
      capabilities: {
        images: true,
        serverTools: true,
        inlineTitle: true,
        latestReminder: true,
      },
    },
    {
      model: 'deepseek-v4-pro',
      labelKey: 'chatModelDeepSeekPro',
      capabilities: {
        images: false,
        serverTools: false,
        inlineTitle: false,
        latestReminder: false,
      },
    },
  ])
  assert.deepEqual(getUnsupportedDeepSeekModelCapabilities(DEEPSEEK_CHAT_MODELS[1]), [
    'images',
    'serverTools',
    'inlineTitle',
    'latestReminder',
  ])
  assert.equal(getChatTargetSupportsImages({ provider: 'deepseek', model: 'deepseek-flash' }), true)
  assert.equal(
    getChatTargetSupportsImages({ provider: 'deepseek', model: 'deepseek-v4-pro' }),
    false
  )
})

test('round-trips the remembered LM Studio model selection', () => {
  const target = {
    provider: 'lmStudio',
    model: 'local/reasoning-model',
    contextWindow: 16_384,
    supportsImages: true,
  }
  assert.deepEqual(decodeStoredChatTarget(encodeChatTarget(target)), target)
})

test('round-trips an independent remembered Strata model selection', () => {
  const target = {
    provider: 'strata',
    model: 'qwen4-35b-a3b',
    contextWindow: 16_384,
    supportsImages: false,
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

test('round-trips the remembered DeepSeek V4 Pro selection', () => {
  const target = { provider: 'deepseek', model: 'deepseek-v4-pro' }
  assert.deepEqual(decodeStoredChatTarget(encodeChatTarget(target)), target)
})
