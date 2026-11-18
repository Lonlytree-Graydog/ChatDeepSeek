import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildSingleImagePrompt,
  buildSingleVideoPrompt,
  fallbackImagePrompts,
  parseImagePromptPlan,
} from '../src/services/api/imagePrompts.ts'

test('parses a strict image prompt plan', () => {
  assert.deepEqual(
    parseImagePromptPlan(
      '```json\n["spring landscape", "summer landscape", "autumn landscape", "winter landscape"]\n```',
      4
    ),
    ['spring landscape', 'summer landscape', 'autumn landscape', 'winter landscape']
  )
})

test('rejects incomplete or duplicate image prompt plans', () => {
  assert.equal(parseImagePromptPlan('["spring", "summer"]', 4), null)
  assert.equal(parseImagePromptPlan('["same", "same"]', 2), null)
})

test('adds a single-image constraint without changing one-image prompts', () => {
  assert.equal(buildSingleImagePrompt('one image', 0, 1), 'one image')
  const prompts = fallbackImagePrompts('four seasonal paintings', 4)
  assert.equal(prompts.length, 4)
  for (const [index, prompt] of prompts.entries()) {
    assert.match(prompt, new RegExp(`output ${index + 1} of 4`))
    assert.match(prompt, /Do not create a collage/)
  }
})

test('adds a no-montage constraint to multi-video prompts', () => {
  const prompt = buildSingleVideoPrompt('a short landscape clip', 1, 3)
  assert.match(prompt, /output 2 of 3/)
  assert.match(prompt, /one standalone video file/)
  assert.match(prompt, /Do not create a storyboard/)
})
