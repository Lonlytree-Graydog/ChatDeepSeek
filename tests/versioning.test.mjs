import assert from 'node:assert/strict'
import test from 'node:test'
import {
  archiveUnreleased,
  resolveNextVersion,
  validateVersionState,
} from '../scripts/versioning.mjs'

const packageText = JSON.stringify({ version: '0.8.11' })
const changelog = `# Changelog

## Unreleased

- Pending change.

## 0.8.11 - 2026-11-24

- Current change.

## 0.8.10 - 2026-11-22

- Previous change.
`

test('accepts aligned package, changelog, README artifacts, and tag', () => {
  const result = validateVersionState({
    packageText,
    changelog,
    tag: 'v0.8.11',
    readmes: {
      'README.md': 'ChatDeepSeek-0.8.11-x64.exe ChatDeepSeek-Setup-0.8.11-x64.exe',
    },
  })

  assert.deepEqual(result.errors, [])
})

test('reports version, tag, ordering, and README mismatches', () => {
  const staleReadme = 'ChatDeepSeek-0.8.10-x64.exe'
  const unordered = changelog.replace(
    '## 0.8.11 - 2026-11-24\n\n- Current change.\n\n## 0.8.10 - 2026-11-22',
    '## 0.8.10 - 2026-11-22\n\n- Current change.\n\n## 0.8.11 - 2026-11-24'
  )
  const result = validateVersionState({
    packageText: JSON.stringify({ version: '0.8.12' }),
    changelog: unordered,
    tag: 'v0.8.11',
    readmes: { 'README.md': staleReadme },
  })

  assert.match(result.errors.join('\n'), /does not match the latest changelog release/)
  assert.match(result.errors.join('\n'), /must be newer than/)
  assert.match(result.errors.join('\n'), /Release tag v0\.8\.11/)
  assert.match(result.errors.join('\n'), /artifact version 0\.8\.10/)
})

test('resolves release increments and rejects non-increasing versions', () => {
  assert.equal(resolveNextVersion('0.8.11', 'patch'), '0.8.12')
  assert.equal(resolveNextVersion('0.8.11', 'minor'), '0.9.0')
  assert.equal(resolveNextVersion('0.8.11', 'major'), '1.0.0')
  assert.throws(() => resolveNextVersion('0.8.11', '0.8.11'), /must be newer/)
})

test('archives Unreleased before the new dated release without losing entries', () => {
  const released = archiveUnreleased(changelog, '0.8.12', '2026-11-29')
  const result = validateVersionState({
    packageText: JSON.stringify({ version: '0.8.12' }),
    changelog: released,
  })

  assert.deepEqual(result.errors, [])
  assert.ok(released.indexOf('## Unreleased') < released.indexOf('## 0.8.12 - 2026-11-29'))
  assert.match(released, /## 0\.8\.12 - 2026-11-29\n\n- Pending change\./)
  assert.match(released, /## Unreleased\n\n- No unreleased changes\./)
})
