import assert from 'node:assert/strict'
import test from 'node:test'
import { formatReplyFileTimestamp, markdownByteLength } from '../src/services/replyFile.ts'

test('formats a display-safe timestamp for a virtual reply file', () => {
  const timestamp = new Date(2026, 11, 15, 9, 5).getTime()
  assert.equal(formatReplyFileTimestamp(timestamp), '2026-12-15 09-05')
})

test('measures UTF-8 Markdown without changing the content', () => {
  const content = '# 标题\n\n正文'
  assert.equal(markdownByteLength(content), new TextEncoder().encode(content).byteLength)
  assert.equal(markdownByteLength(''), 0)
})
