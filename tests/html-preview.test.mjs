import assert from 'node:assert/strict'
import test from 'node:test'
import { preparePreviewWithFallback } from '../src/services/markdown/previewPreparation.ts'

test('awaits preview preparation before handing content to the viewer', async () => {
  let resolve
  const prepared = preparePreviewWithFallback(
    '<main>\\[x^2\\]</main>',
    () =>
      new Promise((next) => {
        resolve = next
      })
  )
  const observed = []
  void prepared.then((value) => observed.push(value))

  await Promise.resolve()
  assert.deepEqual(observed, [])

  resolve('<main><span class="katex">x²</span></main>')
  assert.equal(await prepared, '<main><span class="katex">x²</span></main>')
  await Promise.resolve()
  assert.deepEqual(observed, ['<main><span class="katex">x²</span></main>'])
})

test('opens the original HTML when formula preparation fails', async () => {
  const source = '<main>\\[x^2\\]</main>'
  assert.equal(
    await preparePreviewWithFallback(source, () => Promise.reject(new Error('chunk unavailable'))),
    source
  )
})

test('opens the original HTML when formula preparation stalls', async () => {
  const source = '<main>\\[x^2\\]</main>'
  assert.equal(await preparePreviewWithFallback(source, () => new Promise(() => {}), 10), source)
})
