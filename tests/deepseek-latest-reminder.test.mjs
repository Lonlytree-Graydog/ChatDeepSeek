import assert from 'node:assert/strict'
import test from 'node:test'
import { toRequestMessages } from '../src/services/chat/reply.ts'

const history = [
  {
    id: 'user-1',
    role: 'user',
    content: 'first question',
    files: [],
    createdAt: 1,
  },
  {
    id: 'assistant-1',
    role: 'assistant',
    createdAt: 2,
    model: 'deepseek-flash',
    prefix: true,
    status: 'done',
    blocks: [{ type: 'text', text: 'first answer' }],
    latestReminder: 'old-reminder',
  },
]
const question = {
  id: 'user-2',
  role: 'user',
  content: 'second question',
  files: [],
  createdAt: 3,
}

test('keeps latest_reminder messages for models that support the extension', () => {
  const messages = toRequestMessages(history, question, undefined, false, 'new-reminder')
  assert.deepEqual(
    messages.map((message) => message.role),
    ['latest_reminder', 'user', 'assistant', 'latest_reminder', 'user']
  )
})

test('removes current and historical latest_reminder messages for DeepSeek V4 Pro', () => {
  const messages = toRequestMessages(
    history,
    question,
    undefined,
    false,
    'new-reminder',
    undefined,
    false
  )
  assert.deepEqual(
    messages.map((message) => message.role),
    ['user', 'assistant', 'user']
  )
  assert.equal(JSON.stringify(messages).includes('reminder'), false)
})
