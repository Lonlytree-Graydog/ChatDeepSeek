import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildReplyFileName,
  formatReplyFileTimestamp,
  getReplyFilePresentation,
  markdownByteLength,
  sanitizeGeneratedReplyFileTitle,
} from '../src/services/replyFile.ts'
import {
  buildReplyFileTitleInput,
  replyFileTitleCacheKey,
} from '../src/services/replyFileTitleCore.ts'

test('formats a display-safe timestamp for a virtual reply file', () => {
  const timestamp = new Date(2026, 11, 15, 9, 5).getTime()
  assert.equal(formatReplyFileTimestamp(timestamp), '2026-12-15 09-05')
})

test('measures UTF-8 Markdown without changing the content', () => {
  const content = '# 标题\n\n正文'
  assert.equal(markdownByteLength(content), new TextEncoder().encode(content).byteLength)
  assert.equal(markdownByteLength(''), 0)
})

test('prefers a readable first Markdown heading for the reply file name', () => {
  assert.equal(
    buildReplyFileName(
      '前言\n\n## [季度费用](https://example.com) **汇总**\n\n正文',
      '年度预算',
      '回复 2026-12-15 09-05.md'
    ),
    '季度费用 汇总.md'
  )
})

test('uses the first meaningful sentence when a reply has no heading', () => {
  assert.equal(
    buildReplyFileName(
      '第一句是 **重点**，后面还有更多内容。\n第二行',
      '项目讨论',
      '回复 2026-12-15 09-05.md'
    ),
    '第一句是 重点 后面还有更多内容.md'
  )
})

test('combines a generic heading with the generated conversation title', () => {
  assert.equal(
    buildReplyFileName('## 总结\n\n正文', '年度预算复盘', '回复.md'),
    '年度预算复盘-总结.md'
  )
  assert.equal(
    buildReplyFileName('## 总结\n\n成本下降的主要原因有三项。', '', '回复.md'),
    '成本下降的主要原因有三项.md'
  )
  assert.equal(buildReplyFileName('## 总结\n\n正文', '总结', '回复.md'), '总结.md')
})

test('skips fenced code and sanitizes unsafe or reserved names', () => {
  assert.equal(
    buildReplyFileName(
      '```md\n# 代码里的标题\n```\n\n',
      '接口费用分析',
      '回复 2026-12-15 09-05.md'
    ),
    '接口费用分析.md'
  )
  assert.equal(buildReplyFileName('# CON', '对话', '回复.md'), '_CON.md')
  assert.equal(
    buildReplyFileName('# 2026: Q4/Q1? **预算**', '对话', '回复.md'),
    '2026 Q4 Q1 预算.md'
  )
  assert.equal(buildReplyFileName('```\nconst value = 1\n```', '', '回复.md'), '回复.md')
  assert.equal(Array.from(buildReplyFileName(`# ${'长'.repeat(40)}`, '', '回复.md')).length, 35)
})

test('sanitizes model-generated titles and rejects generic or empty output', () => {
  assert.equal(
    sanitizeGeneratedReplyFileTitle('文件名：“季度预算复盘.md”\n这里是额外解释'),
    '季度预算复盘'
  )
  assert.equal(sanitizeGeneratedReplyFileTitle('## 接口费用优化'), '接口费用优化')
  assert.equal(sanitizeGeneratedReplyFileTitle('总结'), null)
  assert.equal(sanitizeGeneratedReplyFileTitle('   '), null)
})

test('keeps text replies in file form from generation start while respecting media and disabled states', () => {
  assert.equal(
    getReplyFilePresentation({
      enabled: true,
      streaming: true,
      hasMarkdown: false,
      hasMedia: false,
    }),
    'generating'
  )
  assert.equal(
    getReplyFilePresentation({
      enabled: true,
      streaming: true,
      hasMarkdown: false,
      hasMedia: true,
    }),
    'hidden'
  )
  assert.equal(
    getReplyFilePresentation({
      enabled: true,
      streaming: true,
      hasMarkdown: true,
      hasMedia: true,
    }),
    'generating'
  )
  assert.equal(
    getReplyFilePresentation({
      enabled: true,
      streaming: false,
      hasMarkdown: true,
      hasMedia: false,
    }),
    'ready'
  )
  assert.equal(
    getReplyFilePresentation({
      enabled: false,
      streaming: true,
      hasMarkdown: false,
      hasMedia: false,
    }),
    'hidden'
  )
})

test('builds a bounded model input and a content-specific cache key', () => {
  const longReply = `开头-${'中'.repeat(6000)}-结尾`
  const input = buildReplyFileTitleInput({
    conversationTitle: '预算讨论',
    userPrompt: '请分析预算',
    markdown: longReply,
  })
  const parsed = JSON.parse(input)
  assert.equal(parsed.conversationTitle, '预算讨论')
  assert.equal(parsed.userQuestion, '请分析预算')
  assert.ok(parsed.assistantReply.startsWith('开头-'))
  assert.ok(parsed.assistantReply.endsWith('-结尾'))
  assert.ok(parsed.assistantReply.includes('…'))

  const context = {
    messageId: 'message-1',
    markdown: '# 预算结论',
    userPrompt: '请分析预算',
    conversationTitle: '预算讨论',
  }
  assert.equal(replyFileTitleCacheKey(context), replyFileTitleCacheKey({ ...context }))
  assert.notEqual(
    replyFileTitleCacheKey(context),
    replyFileTitleCacheKey({ ...context, markdown: '# 新的预算结论' })
  )
})
