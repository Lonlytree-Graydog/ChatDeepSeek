const MIB = 1024 * 1024

export const PDF_PREVIEW_MAX_BYTES = 32 * MIB
export const OFFICE_PREVIEW_MAX_BYTES = 32 * MIB
export const TEXT_PREVIEW_MAX_BYTES = 2 * MIB

/**
 * 文本预览只接受明确的常见扩展名。HTML 在这里也按源码显示，不进入浏览器文档模式。
 * 扩大清单时应同时更新预览说明和测试。
 */
const TEXT_PREVIEW_EXTS = new Set([
  'txt',
  'md',
  'markdown',
  'csv',
  'tsv',
  'json',
  'jsonl',
  'log',
  'xml',
  'yaml',
  'yml',
  'ini',
  'cfg',
  'conf',
  'toml',
  'properties',
  'html',
  'htm',
  'xhtml',
  'css',
  'scss',
  'less',
  'js',
  'jsx',
  'mjs',
  'cjs',
  'ts',
  'tsx',
  'py',
  'pyw',
  'java',
  'c',
  'h',
  'cc',
  'cpp',
  'cxx',
  'hpp',
  'cs',
  'go',
  'rs',
  'rb',
  'php',
  'sh',
  'bash',
  'zsh',
  'fish',
  'ps1',
  'bat',
  'cmd',
  'sql',
  'graphql',
  'vue',
])

export type FilePreviewRoute =
  | { kind: 'pdf'; maxBytes: typeof PDF_PREVIEW_MAX_BYTES }
  | { kind: 'office'; maxBytes: typeof OFFICE_PREVIEW_MAX_BYTES }
  | { kind: 'text'; maxBytes: typeof TEXT_PREVIEW_MAX_BYTES }

/** 预览支持范围不随底层依赖扩大；这里只开放上传入口已经存在的主流 Office 扩展名。 */
const OFFICE_PREVIEW_EXTS = new Set(['doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx'])

const fileExtension = (name: string) => {
  const dot = name.lastIndexOf('.')
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : ''
}

/** 只按明确的白名单选择预览器；MIME 和扩展名冲突时不会退回另一种可执行内容。 */
export const resolveFilePreviewRoute = (file: {
  name: string
  mimeType: string
}): FilePreviewRoute | null => {
  const ext = fileExtension(file.name)
  if (ext === 'pdf' || (ext === '' && file.mimeType.toLowerCase() === 'application/pdf')) {
    return { kind: 'pdf', maxBytes: PDF_PREVIEW_MAX_BYTES }
  }
  if (OFFICE_PREVIEW_EXTS.has(ext)) {
    return { kind: 'office', maxBytes: OFFICE_PREVIEW_MAX_BYTES }
  }
  if (TEXT_PREVIEW_EXTS.has(ext)) {
    return { kind: 'text', maxBytes: TEXT_PREVIEW_MAX_BYTES }
  }
  return null
}

export const previewSizeLimitMB = (route: FilePreviewRoute) => route.maxBytes / MIB

export type DecodedTextPreview = {
  text: string
  encoding: 'UTF-8' | 'UTF-16 LE' | 'UTF-16 BE' | 'GB18030'
}

const hasBom = (bytes: Uint8Array, values: number[]) =>
  bytes.length >= values.length && values.every((value, index) => bytes[index] === value)

const countUnexpectedControls = (text: string) => {
  let count = 0
  for (const character of text) {
    const code = character.charCodeAt(0)
    if ((code < 0x20 && code !== 0x09 && code !== 0x0a && code !== 0x0d) || code === 0xfffd) {
      count++
    }
  }
  return count
}

const looksLikeText = (text: string) =>
  text.length > 0 && countUnexpectedControls(text) <= Math.max(8, text.length * 0.005)

/**
 * 先识别 BOM 和无 BOM 的 UTF-16，再严格尝试 UTF-8，最后按中文文本常见的 GB18030 解码。
 * 无法可靠识别时返回 null，不把二进制内容强行渲染成乱码。
 */
export const decodeFilePreviewText = (
  input: ArrayBuffer | Uint8Array
): DecodedTextPreview | null => {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input)
  if (bytes.length === 0) {
    return { text: '', encoding: 'UTF-8' }
  }

  const decode = (label: string) => {
    try {
      return new TextDecoder(label, { fatal: true }).decode(bytes)
    } catch {
      return null
    }
  }

  if (hasBom(bytes, [0xef, 0xbb, 0xbf])) {
    const text = decode('utf-8')?.replace(/^\ufeff/, '')
    return text !== undefined && looksLikeText(text) ? { text, encoding: 'UTF-8' } : null
  }
  if (hasBom(bytes, [0xff, 0xfe])) {
    const text = decode('utf-16le')?.replace(/^\ufeff/, '')
    return text !== undefined && looksLikeText(text) ? { text, encoding: 'UTF-16 LE' } : null
  }
  if (hasBom(bytes, [0xfe, 0xff])) {
    const text = decode('utf-16be')?.replace(/^\ufeff/, '')
    return text !== undefined && looksLikeText(text) ? { text, encoding: 'UTF-16 BE' } : null
  }

  if (bytes.length >= 8 && bytes.length % 2 === 0) {
    let evenZeros = 0
    let oddZeros = 0
    for (let index = 0; index < bytes.length; index++) {
      if (bytes[index] === 0) {
        if (index % 2 === 0) {
          evenZeros++
        } else {
          oddZeros++
        }
      }
    }
    const pairs = bytes.length / 2
    const encoding =
      evenZeros / pairs > 0.2 && oddZeros / pairs < 0.05
        ? 'UTF-16 BE'
        : oddZeros / pairs > 0.2 && evenZeros / pairs < 0.05
          ? 'UTF-16 LE'
          : null
    if (encoding) {
      const text = encoding === 'UTF-16 BE' ? decode('utf-16be') : decode('utf-16le')
      return text !== null && looksLikeText(text) ? { text, encoding } : null
    }
  }

  if (bytes.includes(0)) {
    return null
  }
  const utf8 = decode('utf-8')
  if (utf8 !== null && looksLikeText(utf8)) {
    return { text: utf8, encoding: 'UTF-8' }
  }
  const gb18030 = decode('gb18030')
  return gb18030 !== null && looksLikeText(gb18030) ? { text: gb18030, encoding: 'GB18030' } : null
}
