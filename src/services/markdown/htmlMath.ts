import { ensureKatex } from './katex.js'
import { splitTexDisplayMath, type DisplayMathSegment } from './displayMath.js'

const SKIPPED_ELEMENTS = new Set([
  'CODE',
  'KBD',
  'MATH',
  'PRE',
  'SAMP',
  'SCRIPT',
  'STYLE',
  'TEXTAREA',
  'TITLE',
])

type TextReplacement = {
  node: Text
  segments: DisplayMathSegment[]
}

const canContainRenderedMath = (element: Element) =>
  element.namespaceURI === 'http://www.w3.org/1999/xhtml' &&
  !SKIPPED_ELEMENTS.has(element.tagName) &&
  !element.classList.contains('katex') &&
  !element.classList.contains('katex-display')

const collectTextReplacements = (root: Node) => {
  const replacements: TextReplacement[] = []

  const visit = (parent: Node) => {
    for (const child of Array.from(parent.childNodes)) {
      if (child.nodeType === Node.TEXT_NODE) {
        const segments = splitTexDisplayMath((child as Text).data)
        if (segments?.some((segment) => segment.type === 'displayMath')) {
          replacements.push({ node: child as Text, segments })
        }
      } else if (child.nodeType === Node.ELEMENT_NODE) {
        const element = child as Element
        if (canContainRenderedMath(element)) {
          visit(element)
        }
      }
    }
  }

  visit(root)
  return replacements
}

/**
 * Render display TeX delimiters that are already present as text in a generated
 * HTML document. KaTeX HTML and its resources are inserted before the document
 * reaches the sandboxed iframe, so no network access or in-iframe library is
 * required.
 */
export const prepareHtmlMath = async (html: string) => {
  if (!html.includes('\\[')) {
    return html
  }

  const document = new DOMParser().parseFromString(html, 'text/html')
  const replacements = collectTextReplacements(document.body)
  if (replacements.length === 0) {
    return html
  }

  const [katex, resources] = await Promise.all([
    ensureKatex(),
    import('./katexPreviewResources.js'),
  ])
  const style = document.createElement('style')
  style.dataset.chatdeepseekKatex = ''
  style.textContent = resources.katexPreviewCss
  document.head.appendChild(style)

  for (const replacement of replacements) {
    const fragment = document.createDocumentFragment()
    for (const segment of replacement.segments) {
      if (segment.type === 'text') {
        fragment.appendChild(document.createTextNode(segment.value))
        continue
      }
      const template = document.createElement('template')
      template.innerHTML = katex.renderToString(segment.value, {
        displayMode: true,
        throwOnError: false,
        strict: false,
      })
      fragment.appendChild(template.content.cloneNode(true))
    }
    replacement.node.replaceWith(fragment)
  }

  return `<!doctype html>\n${document.documentElement.outerHTML}`
}
