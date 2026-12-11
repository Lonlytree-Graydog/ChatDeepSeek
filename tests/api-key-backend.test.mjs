import assert from 'node:assert/strict'
import { mkdtemp, readFile, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { startServer } from '../server.js'

test('deletes the stored DeepSeek API Key without removing other local settings', async (t) => {
  const originalEnvironmentKey = process.env.DEEPSEEK_API_KEY
  delete process.env.DEEPSEEK_API_KEY
  t.after(() => {
    if (originalEnvironmentKey === undefined) {
      delete process.env.DEEPSEEK_API_KEY
    } else {
      process.env.DEEPSEEK_API_KEY = originalEnvironmentKey
    }
  })

  const dataDir = await mkdtemp(path.join(os.tmpdir(), 'chatdeepseek-api-key-test-'))
  await writeFile(
    path.join(dataDir, 'settings.json'),
    JSON.stringify({ apiKey: 'stored-key', documentParseMode: 'text_recognition' })
  )
  const backend = await startServer({
    host: '127.0.0.1',
    port: 0,
    dataDir,
    distDir: path.resolve('dist'),
  })
  t.after(() => new Promise((resolve) => backend.server.close(resolve)))
  const origin = `http://${backend.host}:${backend.port}`

  const deleted = await fetch(`${origin}/api/config/key`, { method: 'DELETE' })
  assert.equal(deleted.status, 200)
  assert.deepEqual(await deleted.json(), { configured: false })

  const stored = JSON.parse(await readFile(path.join(dataDir, 'settings.json'), 'utf8'))
  assert.equal(Object.hasOwn(stored, 'apiKey'), false)
  assert.equal(stored.documentParseMode, 'text_recognition')

  const status = await fetch(`${origin}/api/config/key`)
  assert.deepEqual(await status.json(), { configured: false })
})
