import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildLmStudioConversationTitleInput,
  parseCombinedTitleResponse,
  sanitizeGeneratedConversationTitle,
} from '../src/services/chat/lmStudioTitleCore.ts'

test('builds a bounded LM Studio conversation title input from recent turns', () => {
  const longUser = `用户-${'问'.repeat(2000)}`
  const longAnswer = `回答-${'答'.repeat(2500)}`
  const input = JSON.parse(
    buildLmStudioConversationTitleInput([
      { user: '第一轮', assistant: '第一次回答' },
      { user: '第二轮', assistant: '第二次回答' },
      { user: '第三轮', assistant: '第三次回答' },
      { user: longUser, assistant: longAnswer },
    ])
  )
  assert.equal(input.turns.length, 3)
  assert.equal(input.turns[0].user, '第二轮')
  assert.equal(input.turns[2].user.endsWith('…'), true)
  assert.equal(input.turns[2].assistant.endsWith('…'), true)
  assert.equal(Array.from(input.turns[2].user).length, 1200)
  assert.equal(Array.from(input.turns[2].assistant).length, 1800)
})

test('sanitizes model-generated conversation titles', () => {
  assert.equal(
    sanitizeGeneratedConversationTitle('对话标题：“LM Studio 本地模型接入”\n额外说明'),
    'LM Studio 本地模型接入'
  )
  assert.equal(sanitizeGeneratedConversationTitle('## 费用对比'), '费用对比')
  assert.equal(sanitizeGeneratedConversationTitle('Title: Budget review'), 'Budget review')
  assert.equal(sanitizeGeneratedConversationTitle('对话标题'), null)
  assert.equal(sanitizeGeneratedConversationTitle('   '), null)
})

test('parses the combined conversation and reply-file title response', () => {
  assert.deepEqual(
    parseCombinedTitleResponse(
      '```json\n{"conversationTitle":"接口并发控制","replyFileTitle":"限制标题请求并发"}\n```'
    ),
    {
      conversationTitle: '接口并发控制',
      replyFileTitle: '限制标题请求并发',
    }
  )
  assert.deepEqual(parseCombinedTitleResponse('not json'), {
    conversationTitle: null,
    replyFileTitle: null,
  })
})
