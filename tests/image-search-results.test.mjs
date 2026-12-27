import assert from 'node:assert/strict'
import test from 'node:test'
import { hasImageResults, normalizeImageUrl } from '../src/services/chat/imageSearchResults.ts'

test('accepts only web URLs for image-search thumbnails', () => {
  assert.equal(
    normalizeImageUrl(' https://images.example.com/result.jpg?token=preview '),
    'https://images.example.com/result.jpg?token=preview'
  )
  assert.equal(normalizeImageUrl('javascript:alert(1)'), null)
  assert.equal(normalizeImageUrl('not a URL'), null)
  assert.equal(normalizeImageUrl(undefined), null)
})

test('uses the thumbnail view only when a source has an image URL', () => {
  assert.equal(hasImageResults([{ imageUrl: null }, { imageUrl: undefined }]), false)
  assert.equal(
    hasImageResults([{ imageUrl: null }, { imageUrl: 'https://images.example.com/result.jpg' }]),
    true
  )
})
