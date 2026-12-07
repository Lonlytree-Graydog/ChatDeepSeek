import assert from 'node:assert/strict'
import test from 'node:test'
import { groupMediaLibrary, mediaLibraryKinds } from '../src/components/media/mediaLibraryGroups.ts'

test('groups the media library by video, image, and audio', () => {
  const groups = groupMediaLibrary([
    { id: 'image-1', kind: 'image', createdAt: 1 },
    { id: 'audio-1', kind: 'audio', createdAt: 2 },
    { id: 'video-1', kind: 'video', createdAt: 3 },
  ])

  assert.deepEqual(mediaLibraryKinds, ['video', 'image', 'audio'])
  assert.deepEqual(
    mediaLibraryKinds.map((kind) => groups[kind].map((item) => item.id)),
    [['video-1'], ['image-1'], ['audio-1']]
  )
})

test('keeps each media section newest first without mutating its input', () => {
  const items = [
    { id: 'image-old', kind: 'image', createdAt: 10 },
    { id: 'video-new', kind: 'video', createdAt: 30 },
    { id: 'image-new', kind: 'image', createdAt: 20 },
    { id: 'audio-old', kind: 'audio', createdAt: 40 },
    { id: 'audio-new', kind: 'audio', createdAt: 50 },
  ]

  const groups = groupMediaLibrary(items)

  assert.deepEqual(
    groups.image.map((item) => item.id),
    ['image-new', 'image-old']
  )
  assert.deepEqual(
    groups.audio.map((item) => item.id),
    ['audio-new', 'audio-old']
  )
  assert.deepEqual(
    items.map((item) => item.id),
    ['image-old', 'video-new', 'image-new', 'audio-old', 'audio-new']
  )
})
