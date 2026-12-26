import assert from 'node:assert/strict'
import test from 'node:test'
import { fromMarkdown } from 'mdast-util-from-markdown'
import { mathFromMarkdown } from 'mdast-util-math'
import { math } from 'micromark-extension-llm-math'
import {
  displayTexMathMdast,
  displayTexMathSyntax,
  splitTexDisplayMath,
} from '../src/services/markdown/displayMath.ts'

const parse = (input) =>
  fromMarkdown(input, {
    extensions: [math({ singleDollarTextMath: true }), displayTexMathSyntax],
    mdastExtensions: [displayTexMathMdast, mathFromMarkdown()],
  })

const nodesOfType = (node, type) => {
  const matches = node.type === type ? [node] : []
  return node.children
    ? [...matches, ...node.children.flatMap((child) => nodesOfType(child, type))]
    : matches
}

test('renders bracketed TeX as display math inside surrounding prose', () => {
  const formula = String.raw`\[ B=\frac{\mu_0 I}{2\pi a} \]`
  const tree = parse(`公式为：${formula}。`)
  const formulas = nodesOfType(tree, 'displayMath')

  assert.equal(formulas.length, 1)
  assert.equal(formulas[0].value, String.raw` B=\frac{\mu_0 I}{2\pi a} `)
  assert.equal(nodesOfType(tree, 'inlineMath').length, 0)
})

test('keeps bracketed TeX as display math in nested Markdown and across lines', () => {
  const nested = parse(String.raw`**\[ x^2 + y^2 \]**`)
  assert.equal(nodesOfType(nested, 'displayMath').length, 1)

  const multiline = parse(
    String.raw`说明：\[
\frac{a}{b}
\]后续文字`
  )
  assert.equal(nodesOfType(multiline, 'displayMath').length, 1)
  assert.equal(nodesOfType(multiline, 'math').length, 0)
})

test('preserves inline and code math semantics', () => {
  const inline = parse(String.raw`结果为 \(P=IV\)。`)
  assert.equal(nodesOfType(inline, 'inlineMath').length, 1)
  assert.equal(nodesOfType(inline, 'displayMath').length, 0)

  const inlineCode = parse(`示例 \`${String.raw`\[ x^2 \]`}\``)
  assert.equal(nodesOfType(inlineCode, 'inlineCode')[0].value, String.raw`\[ x^2 \]`)
  assert.equal(nodesOfType(inlineCode, 'displayMath').length, 0)

  const fencedCode = parse(
    String.raw`~~~tex
\[ x^2 \]
~~~`
  )
  assert.equal(nodesOfType(fencedCode, 'code')[0].value, String.raw`\[ x^2 \]`)
  assert.equal(nodesOfType(fencedCode, 'displayMath').length, 0)
})

test('does not consume double-backslash escaped delimiters', () => {
  const tree = parse(String.raw`\\[ x^2 \\]`)
  assert.equal(nodesOfType(tree, 'displayMath').length, 0)
  assert.equal(nodesOfType(tree, 'inlineMath').length, 0)
  assert.equal(nodesOfType(tree, 'text')[0].value, String.raw`\[ x^2 \]`)
})

test('splits display TeX found in generated HTML text nodes', () => {
  const formula = String.raw`\[ B=\frac{\mu_0 I}{2\pi a} \]`
  assert.deepEqual(splitTexDisplayMath(`前文 ${formula} 后文`), [
    { type: 'text', value: '前文 ' },
    { type: 'displayMath', value: String.raw` B=\frac{\mu_0 I}{2\pi a} ` },
    { type: 'text', value: ' 后文' },
  ])
  assert.equal(splitTexDisplayMath(String.raw`\[ 未闭合`), null)
  assert.equal(splitTexDisplayMath(String.raw`\\[ 已转义 \\]`), null)
})
