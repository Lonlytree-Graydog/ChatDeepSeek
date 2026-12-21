import assert from 'node:assert/strict'
import test from 'node:test'
import {
  composeChatSystemPrompt,
  DEEPSEEK_SYSTEM_PROMPT,
} from '../src/services/chat/systemPrompt.ts'
import {
  createGreetingIdentity,
  getGreetingSlot,
  getGreetingSource,
  isGreetingSourceAvailable,
  parseStoredGreeting,
  sanitizeGreetingText,
} from '../src/services/greeting/core.ts'

const at = (day, hour, minute = 0) => new Date(2026, 11, day, hour, minute)

test('uses four daily greeting slots and anchors the late slot across midnight', () => {
  const beforeMorning = getGreetingSlot(at(11, 7, 59))
  assert.equal(beforeMorning.key, '2026-12-10T22:00:late')
  assert.equal(beforeMorning.period, 'late')
  assert.equal(beforeMorning.nextChangeAt, at(11, 8).getTime())

  const morning = getGreetingSlot(at(11, 8))
  assert.equal(morning.key, '2026-12-11T08:00:morning')
  assert.equal(morning.nextChangeAt, at(11, 12).getTime())

  const noon = getGreetingSlot(at(11, 12))
  assert.equal(noon.key, '2026-12-11T12:00:noon')
  assert.equal(noon.nextChangeAt, at(11, 18).getTime())

  const evening = getGreetingSlot(at(11, 18))
  assert.equal(evening.key, '2026-12-11T18:00:evening')
  assert.equal(evening.nextChangeAt, at(11, 22).getTime())

  const late = getGreetingSlot(at(11, 22))
  assert.equal(late.key, '2026-12-11T22:00:late')
  assert.equal(late.nextChangeAt, at(12, 8).getTime())
})

test('sanitizes one-line greetings and enforces 10–20 visible characters', () => {
  assert.equal(
    sanitizeGreetingText('“下午好，\n今天也一起完成点什么。”'),
    '下午好， 今天也一起完成点什么。'
  )
  assert.equal(sanitizeGreetingText('1. 早上好'), null)
  assert.equal(sanitizeGreetingText('一二三四五六七八九'), null)
  assert.equal(sanitizeGreetingText('一二三四五六七八九十'), '一二三四五六七八九十')
  assert.equal(
    sanitizeGreetingText('一二三四五六七八九十一二三四五六七八九十'),
    '一二三四五六七八九十一二三四五六七八九十'
  )
  assert.equal(sanitizeGreetingText('一二三四五六七八九十一二三四五六七八九十一'), null)
  assert.equal(sanitizeGreetingText('   '), null)
})

test('routes greetings through DeepSeek or the selected local LM Studio model', () => {
  const deepSeek = getGreetingSource({ provider: 'deepseek', model: 'deepseek-v4-pro' })
  assert.deepEqual(deepSeek, { provider: 'deepseek', model: 'deepseek-flash' })
  assert.equal(
    isGreetingSourceAvailable(deepSeek, {
      apiKeyConfigured: true,
      lmStudioConfigured: false,
      lmStudioModels: [],
    }),
    true
  )
  assert.equal(
    isGreetingSourceAvailable(deepSeek, {
      apiKeyConfigured: false,
      lmStudioConfigured: true,
      lmStudioModels: ['qwen3-8b'],
    }),
    false
  )

  const local = getGreetingSource({
    provider: 'lmStudio',
    model: ' qwen3-8b ',
    contextWindow: 8192,
  })
  assert.deepEqual(local, { provider: 'lmStudio', model: 'qwen3-8b' })
  assert.equal(
    isGreetingSourceAvailable(local, {
      apiKeyConfigured: false,
      lmStudioConfigured: true,
      lmStudioModels: ['qwen3-8b', 'llama-3.2-3b'],
    }),
    true
  )
  assert.equal(
    isGreetingSourceAvailable(local, {
      apiKeyConfigured: true,
      lmStudioConfigured: true,
      lmStudioModels: ['another-model'],
    }),
    false
  )
  assert.equal(getGreetingSource({ provider: 'lmStudio', model: '  ', contextWindow: 8192 }), null)

  const strata = getGreetingSource({
    provider: 'strata',
    model: 'qwen4-35b-a3b',
    contextWindow: 16_384,
  })
  assert.deepEqual(strata, { provider: 'strata', model: 'qwen4-35b-a3b' })
  assert.equal(
    isGreetingSourceAvailable(strata, {
      apiKeyConfigured: false,
      lmStudioConfigured: false,
      lmStudioModels: [],
      strataConfigured: true,
      strataModels: ['qwen4-35b-a3b'],
    }),
    true
  )
})

test('shares one greeting identity across DeepSeek and every local model', () => {
  const location = { region: 'CN', province: '440000', city: '440300' }
  const identity = createGreetingIdentity({
    locale: 'zh-CN',
    location,
  })
  assert.equal(identity, 'zh-CN|CN/440000/440300')
})

test('accepts only greeting caches for the current slot, identity, and text limit', () => {
  const raw = JSON.stringify({
    version: 1,
    slotKey: '2026-12-11T12:00:noon',
    identity: 'zh-CN|CN/440000/440300',
    text: '中午好，记得先休息一下。',
    generatedAt: 1,
  })
  assert.equal(
    parseStoredGreeting(raw, '2026-12-11T12:00:noon', 'zh-CN|CN/440000/440300')?.text,
    '中午好，记得先休息一下。'
  )
  const legacyLocal = JSON.stringify({
    version: 1,
    slotKey: '2026-12-11T12:00:noon',
    identity: 'zh-CN|CN/440000/440300|["lmStudio","qwen3-8b"]',
    text: '中午好，记得先休息一下。',
    generatedAt: 1,
  })
  assert.equal(
    parseStoredGreeting(legacyLocal, '2026-12-11T12:00:noon', 'zh-CN|CN/440000/440300')?.identity,
    'zh-CN|CN/440000/440300'
  )
  assert.equal(parseStoredGreeting(raw, '2026-12-11T18:00:evening', 'zh-CN|CN/440000/440300'), null)
  assert.equal(parseStoredGreeting(raw, '2026-12-11T12:00:noon', 'en-US|'), null)
  assert.equal(
    parseStoredGreeting(
      raw.replace('中午好，记得先休息一下。', '中午好'),
      '2026-12-11T12:00:noon',
      'zh-CN|CN/440000/440300'
    ),
    null
  )
  assert.equal(parseStoredGreeting('{broken', '2026-12-11T12:00:noon', 'zh-CN|'), null)
})

test('appends custom chat instructions without replacing the built-in identity', () => {
  assert.equal(composeChatSystemPrompt('  '), DEEPSEEK_SYSTEM_PROMPT)
  const prompt = composeChatSystemPrompt('  先给结论，再解释原因。  ')
  assert.match(prompt, new RegExp(DEEPSEEK_SYSTEM_PROMPT))
  assert.match(prompt, /先给结论，再解释原因。/)
  assert.ok(prompt.endsWith('先给结论，再解释原因。'))
})
