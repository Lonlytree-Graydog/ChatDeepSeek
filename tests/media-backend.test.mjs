import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { startServer } from '../server.js'

const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZfS8AAAAASUVORK5CYII=',
  'base64'
)
const audio = Buffer.from('ID3mock-audio-data')

test('manages media providers and returns generated image/audio without exposing keys', async (t) => {
  const mockProvider = http.createServer(async (request, response) => {
    for await (const _chunk of request) {
      // Drain the request body.
    }
    if (request.url === '/v1/images/generations') {
      response.writeHead(200, { 'Content-Type': 'application/json' })
      response.end(JSON.stringify({ data: [{ b64_json: png.toString('base64') }] }))
      return
    }
    if (request.url === '/v1/audio/speech') {
      response.writeHead(200, { 'Content-Type': 'audio/mpeg' })
      response.end(audio)
      return
    }
    response.writeHead(404)
    response.end()
  })
  await new Promise((resolve) => mockProvider.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise((resolve) => mockProvider.close(resolve)))

  const dataDir = await mkdtemp(path.join(os.tmpdir(), 'chatdeepseek-media-test-'))
  await mkdir(dataDir, { recursive: true })
  await writeFile(path.join(dataDir, 'settings.json'), JSON.stringify({ apiKey: 'deepseek-key' }))

  const mockAddress = mockProvider.address()
  assert.equal(typeof mockAddress, 'object')
  const baseUrl = `http://127.0.0.1:${mockAddress.port}/v1`
  const backend = await startServer({
    host: '127.0.0.1',
    port: 0,
    dataDir,
    distDir: path.resolve('dist'),
  })
  t.after(() => new Promise((resolve) => backend.server.close(resolve)))
  const origin = `http://${backend.host}:${backend.port}`

  const createProvider = async (name, kind, model) => {
    const response = await fetch(`${origin}/api/media/providers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name,
        kind,
        baseUrl,
        models: [model],
        apiKey: `${kind}-key`,
      }),
    })
    assert.equal(response.status, 200)
    return (await response.json()).provider
  }

  const imageProvider = await createProvider('Mock Image', 'image', 'mock-image')
  const audioProvider = await createProvider('Mock Audio', 'audio', 'mock-tts')

  const providersResponse = await fetch(`${origin}/api/media/providers`)
  const providers = await providersResponse.json()
  assert.equal(providers.providers.length, 2)
  assert.equal(JSON.stringify(providers).includes('image-key'), false)
  assert.equal(JSON.stringify(providers).includes('audio-key'), false)

  const imageResponse = await fetch(`${origin}/api/media/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      providerId: imageProvider.id,
      model: 'mock-image',
      kind: 'image',
      prompt: 'a tiny test image',
      size: '1024x1024',
    }),
  })
  assert.equal(imageResponse.status, 200)
  assert.match(imageResponse.headers.get('content-type') ?? '', /^image\/png/)
  assert.deepEqual(Buffer.from(await imageResponse.arrayBuffer()), png)

  const audioResponse = await fetch(`${origin}/api/media/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      providerId: audioProvider.id,
      model: 'mock-tts',
      kind: 'audio',
      prompt: 'hello from the test',
      voice: 'alloy',
    }),
  })
  assert.equal(audioResponse.status, 200)
  assert.match(audioResponse.headers.get('content-type') ?? '', /^audio\/mpeg/)
  assert.deepEqual(Buffer.from(await audioResponse.arrayBuffer()), audio)

  const stored = JSON.parse(await readFile(path.join(dataDir, 'settings.json'), 'utf8'))
  assert.equal(stored.apiKey, 'deepseek-key')
  assert.equal(stored.mediaProviders.length, 2)
})
