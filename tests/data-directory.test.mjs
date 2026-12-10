import assert from 'node:assert/strict'
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import {
  copyApplicationData,
  inspectDataDirectoryChange,
  shouldPersistStartupDataDirectory,
} from '../electron/data-directory.js'

const exists = async (target) => {
  try {
    await access(target)
    return true
  } catch {
    return false
  }
}

test('copies user data to an empty destination without browser caches or locks', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'chatdeepseek-data-test-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const source = path.join(root, 'source')
  const destination = path.join(root, 'destination')
  await mkdir(path.join(source, 'IndexedDB', 'http_127.0.0.1_32178.indexeddb.leveldb'), {
    recursive: true,
  })
  await mkdir(path.join(source, 'Cache'), { recursive: true })
  await writeFile(
    path.join(source, 'IndexedDB', 'http_127.0.0.1_32178.indexeddb.leveldb', 'CURRENT'),
    'db'
  )
  await writeFile(path.join(source, 'Cache', 'discard-me'), 'cache')
  await writeFile(path.join(source, 'settings.json'), '{"apiKey":"kept"}')
  await writeFile(path.join(source, 'bootstrap.json'), '{"discard":true}')
  await writeFile(path.join(source, 'lockfile'), '')

  const plan = inspectDataDirectoryChange(source, destination)
  assert.deepEqual(
    {
      ok: plan.ok,
      willMigrate: plan.willMigrate,
      unchanged: plan.unchanged,
      dataDirectory: plan.dataDirectory,
    },
    {
      ok: true,
      willMigrate: true,
      unchanged: false,
      dataDirectory: destination,
    }
  )

  copyApplicationData(source, destination)
  assert.equal(await readFile(path.join(destination, 'settings.json'), 'utf8'), '{"apiKey":"kept"}')
  assert.equal(
    await exists(
      path.join(destination, 'IndexedDB', 'http_127.0.0.1_32178.indexeddb.leveldb', 'CURRENT')
    ),
    true
  )
  assert.equal(await exists(path.join(destination, 'Cache')), false)
  assert.equal(await exists(path.join(destination, 'bootstrap.json')), false)
  assert.equal(await exists(path.join(destination, 'lockfile')), false)
})

test('reuses an existing app data directory and rejects unsafe destinations', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'chatdeepseek-data-test-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const source = path.join(root, 'source')
  const existing = path.join(root, 'existing')
  const unrelated = path.join(root, 'unrelated')
  await mkdir(source, { recursive: true })
  await mkdir(path.join(existing, 'IndexedDB'), { recursive: true })
  await mkdir(unrelated, { recursive: true })
  await writeFile(path.join(unrelated, 'notes.txt'), 'keep')

  const reuse = inspectDataDirectoryChange(source, existing)
  assert.equal(reuse.ok, true)
  assert.equal(reuse.willMigrate, false)
  assert.equal(reuse.unchanged, false)

  assert.deepEqual(inspectDataDirectoryChange(source, unrelated), {
    ok: false,
    error: 'not-empty',
  })
  assert.deepEqual(inspectDataDirectoryChange(source, path.join(source, 'nested')), {
    ok: false,
    error: 'overlap',
  })
  assert.deepEqual(inspectDataDirectoryChange(source, root), {
    ok: false,
    error: 'overlap',
  })
  assert.throws(() => copyApplicationData(source, path.join(source, 'nested')), /overlap/)
})

test('keeps environment data-directory overrides out of persisted startup settings', () => {
  assert.equal(shouldPersistStartupDataDirectory(undefined), true)
  assert.equal(shouldPersistStartupDataDirectory(''), true)
  assert.equal(shouldPersistStartupDataDirectory('   '), true)
  assert.equal(shouldPersistStartupDataDirectory('D:\\temporary-chatdeepseek-data'), false)
})
