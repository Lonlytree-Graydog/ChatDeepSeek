import assert from 'node:assert/strict'
import test from 'node:test'
import {
  closeSearchPanel,
  setHoveredSearchSource,
  toggleSearchPanel,
  useSearchPanel,
} from '../src/components/search/searchPanelState.ts'

test('tracks a cited source only while the search-results panel is open', () => {
  closeSearchPanel()
  setHoveredSearchSource('https://example.com/closed')
  assert.equal(useSearchPanel.getState().hoveredSourceUrl, null)

  toggleSearchPanel('result-entry', [])
  setHoveredSearchSource('https://example.com/cited')
  assert.equal(useSearchPanel.getState().hoveredSourceUrl, 'https://example.com/cited')

  setHoveredSearchSource(null)
  assert.equal(useSearchPanel.getState().hoveredSourceUrl, null)

  setHoveredSearchSource('https://example.com/cited')
  closeSearchPanel()
  assert.equal(useSearchPanel.getState().entry, null)
  assert.equal(useSearchPanel.getState().hoveredSourceUrl, null)
})
