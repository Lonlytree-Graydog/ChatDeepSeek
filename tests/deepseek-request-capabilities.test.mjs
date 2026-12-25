import assert from 'node:assert/strict'
import test from 'node:test'
import { DEEPSEEK_CHAT_MODELS } from '../src/services/chat/targets.ts'
import { getDeepSeekRequestOptions } from '../src/services/chat/requestCapabilities.ts'

const flash = DEEPSEEK_CHAT_MODELS.find((profile) => profile.model === 'deepseek-flash')
const pro = DEEPSEEK_CHAT_MODELS.find((profile) => profile.model === 'deepseek-v4-pro')

test('keeps Flash link reading, search, and inline titles in its request extensions', () => {
  assert.deepEqual(
    getDeepSeekRequestOptions({
      profile: flash,
      search: false,
      includeTitle: false,
    }),
    {
      tools: [{ type: 'deepseek_read_url', name: 'deepseek_read_url' }],
    }
  )
  assert.deepEqual(
    getDeepSeekRequestOptions({
      profile: flash,
      search: true,
      includeTitle: true,
    }),
    {
      tools: [
        { type: 'deepseek_read_url', name: 'deepseek_read_url' },
        { type: 'deepseek_web_search', name: 'deepseek_web_search' },
      ],
      title: { enabled: true },
    }
  )
})

test('omits Flash-only server tools and inline titles from every V4 Pro request', () => {
  assert.deepEqual(
    getDeepSeekRequestOptions({
      profile: pro,
      search: true,
      includeTitle: true,
    }),
    {}
  )
})

test('restores request extensions when a model profile enables their capabilities', () => {
  assert.ok(pro)
  const updatedPro = {
    ...pro,
    capabilities: {
      ...pro.capabilities,
      serverTools: true,
      inlineTitle: true,
    },
  }
  assert.deepEqual(
    getDeepSeekRequestOptions({
      profile: updatedPro,
      search: true,
      includeTitle: true,
    }),
    {
      tools: [
        { type: 'deepseek_read_url', name: 'deepseek_read_url' },
        { type: 'deepseek_web_search', name: 'deepseek_web_search' },
      ],
      title: { enabled: true },
    }
  )
})
