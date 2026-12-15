import assert from 'node:assert/strict'
import test from 'node:test'
import {
  decodeFilePreviewText,
  PDF_PREVIEW_MAX_BYTES,
  previewSizeLimitMB,
  resolveFilePreviewRoute,
  TEXT_PREVIEW_MAX_BYTES,
} from '../src/services/filePreview.ts'

test('routes only explicit PDF, Office, and text preview formats', () => {
  assert.deepEqual(resolveFilePreviewRoute({ name: 'report.PDF', mimeType: '' }), {
    kind: 'pdf',
    maxBytes: PDF_PREVIEW_MAX_BYTES,
  })
  assert.deepEqual(resolveFilePreviewRoute({ name: 'notes.md', mimeType: 'text/markdown' }), {
    kind: 'text',
    maxBytes: TEXT_PREVIEW_MAX_BYTES,
  })
  assert.equal(resolveFilePreviewRoute({ name: 'page.html', mimeType: 'text/html' })?.kind, 'text')
  assert.equal(resolveFilePreviewRoute({ name: 'diagram.svg', mimeType: 'image/svg+xml' }), null)
  assert.equal(
    resolveFilePreviewRoute({
      name: 'report.docx',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    })?.kind,
    'office'
  )
  assert.equal(resolveFilePreviewRoute({ name: 'slides.ppt', mimeType: '' })?.kind, 'office')
  assert.equal(resolveFilePreviewRoute({ name: 'sheet.xlsx', mimeType: '' })?.kind, 'office')
  assert.equal(resolveFilePreviewRoute({ name: 'macro.docm', mimeType: '' }), null)
  assert.equal(resolveFilePreviewRoute({ name: 'photo.png', mimeType: 'image/png' }), null)
  assert.equal(previewSizeLimitMB({ kind: 'text', maxBytes: TEXT_PREVIEW_MAX_BYTES }), 2)
})

test('decodes strict UTF-8 and both BOM-marked UTF-16 encodings', () => {
  const utf8 = new TextEncoder().encode('中文 preview')
  assert.deepEqual(decodeFilePreviewText(utf8), { text: '中文 preview', encoding: 'UTF-8' })

  const utf16le = new Uint8Array([0xff, 0xfe, 0x2d, 0x4e, 0x87, 0x65])
  assert.deepEqual(decodeFilePreviewText(utf16le), { text: '中文', encoding: 'UTF-16 LE' })

  const utf16be = new Uint8Array([0xfe, 0xff, 0x4e, 0x2d, 0x65, 0x87])
  assert.deepEqual(decodeFilePreviewText(utf16be), { text: '中文', encoding: 'UTF-16 BE' })
})

test('falls back to GB18030 for Chinese legacy text and rejects binary data', () => {
  const gb18030 = new Uint8Array([0xb2, 0xe2, 0xca, 0xd4])
  assert.deepEqual(decodeFilePreviewText(gb18030), { text: '测试', encoding: 'GB18030' })
  assert.equal(decodeFilePreviewText(new Uint8Array([0, 1, 2, 3, 4, 5])), null)
})
