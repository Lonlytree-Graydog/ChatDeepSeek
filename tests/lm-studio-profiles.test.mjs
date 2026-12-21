import assert from 'node:assert/strict'
import test from 'node:test'
import {
  mergeDiscoveredLocalModels,
  mergeDiscoveredLmStudioModels,
} from '../src/services/chat/lmStudioProfiles.ts'

test('automatically adds every discovered LM Studio model without replacing existing settings', () => {
  const merged = mergeDiscoveredLmStudioModels({
    profiles: [
      { model: 'qwen3-8b', contextWindow: '16384', supportsImages: false },
      { model: '', contextWindow: '32768', supportsImages: false },
    ],
    availableModels: ['qwen3-8b', 'gemma-3-vision', 'llama-3.2'],
    visionModels: ['qwen3-8b', 'gemma-3-vision'],
    defaultContextWindow: 8192,
    maxModels: 32,
  })

  assert.deepEqual(merged, [
    { model: 'qwen3-8b', contextWindow: '16384', supportsImages: true },
    { model: 'gemma-3-vision', contextWindow: '32768', supportsImages: true },
    { model: 'llama-3.2', contextWindow: '8192', supportsImages: false },
  ])

  const refreshed = mergeDiscoveredLmStudioModels({
    profiles: merged,
    availableModels: ['qwen3-8b', 'gemma-3-vision', 'llama-3.2'],
    visionModels: ['qwen3-8b', 'gemma-3-vision'],
    defaultContextWindow: 8192,
    maxModels: 32,
  })
  assert.deepEqual(refreshed, merged)
})

test('does not exceed the configured LM Studio model limit', () => {
  const merged = mergeDiscoveredLmStudioModels({
    profiles: [],
    availableModels: ['one', 'two', 'three'],
    visionModels: [],
    defaultContextWindow: 8192,
    maxModels: 2,
  })
  assert.deepEqual(
    merged.map((profile) => profile.model),
    ['one', 'two']
  )
})

test('Strata model discovery fills context and image capability without dropping configured models', () => {
  const merged = mergeDiscoveredLocalModels({
    profiles: [
      { model: 'strata-existing', contextWindow: '8192', supportsImages: false },
      { model: 'manual-only', contextWindow: '32768', supportsImages: true },
    ],
    discoveredModels: [
      {
        model: 'strata-existing',
        contextWindow: 16_384,
        supportsImages: true,
      },
      {
        model: 'strata-text',
        contextWindow: 8192,
        supportsImages: false,
      },
    ],
    defaultContextWindow: 8192,
    maxModels: 32,
  })
  assert.deepEqual(merged, [
    { model: 'strata-existing', contextWindow: '16384', supportsImages: true },
    { model: 'manual-only', contextWindow: '32768', supportsImages: true },
    { model: 'strata-text', contextWindow: '8192', supportsImages: false },
  ])
})
