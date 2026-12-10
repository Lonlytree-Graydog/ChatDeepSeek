import assert from 'node:assert/strict'
import test from 'node:test'
import { composerModes, nextComposerMode } from '../src/components/media/mediaModes.ts'
import {
  adjacentMediaIndex,
  previewNavigationEdge,
} from '../src/components/base/previewNavigation.ts'

test('cycles input modes in the order shown by the composer', () => {
  assert.deepEqual(composerModes, ['chat', 'image', 'audio', 'video'])
  assert.deepEqual(composerModes.map(nextComposerMode), ['image', 'audio', 'video', 'chat'])
})

test('wraps adjacent media navigation and rejects missing items', () => {
  assert.equal(adjacentMediaIndex(3, 0, -1), 2)
  assert.equal(adjacentMediaIndex(3, 2, 1), 0)
  assert.equal(adjacentMediaIndex(3, 1, 1), 2)
  assert.equal(adjacentMediaIndex(0, 0, 1), -1)
  assert.equal(adjacentMediaIndex(3, -1, 1), -1)
})

test('reveals preview navigation only within the left and right edge zones', () => {
  assert.equal(previewNavigationEdge(80, 0, 1000), 'previous')
  assert.equal(previewNavigationEdge(500, 0, 1000), null)
  assert.equal(previewNavigationEdge(930, 0, 1000), 'next')
  assert.equal(previewNavigationEdge(-1, 0, 1000), null)
  assert.equal(previewNavigationEdge(1001, 0, 1000), null)
})
