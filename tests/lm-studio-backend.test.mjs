import assert from 'node:assert/strict'
import { mkdtemp, readFile, writeFile } from 'node:fs/promises'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { startServer } from '../server.js'

const listen = async (server) => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  assert.equal(typeof address, 'object')
  return address.port
}

const readBody = async (request) => {
  const chunks = []
  for await (const chunk of request) {
    chunks.push(chunk)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

const readEvents = (text) =>
  text
    .trim()
    .split(/\n\n/)
    .filter(Boolean)
    .map((block) => {
      const lines = block.split(/\n/)
      const event = lines
        .find((line) => line.startsWith('event:'))
        ?.slice(6)
        .trim()
      const data = lines
        .find((line) => line.startsWith('data:'))
        ?.slice(5)
        .trim()
      return { event, data: JSON.parse(data ?? 'null') }
    })

test('routes LM Studio text chat through the local backend', async (t) => {
  let chatBody = null
  let modelsRequested = 0
  const lmStudio = http.createServer(async (request, response) => {
    if (request.method === 'GET' && request.url === '/v1/models') {
      modelsRequested++
      response.writeHead(200, { 'Content-Type': 'application/json' })
      response.end(
        JSON.stringify({
          object: 'list',
          data: [{ id: 'local-text-model' }, { id: 'another-local-model' }],
        })
      )
      return
    }
    if (request.method === 'GET' && request.url === '/api/v0/models') {
      response.writeHead(200, { 'Content-Type': 'application/json' })
      response.end(
        JSON.stringify({
          data: [
            { id: 'local-text-model', type: 'vlm' },
            { id: 'another-local-model', type: 'llm' },
          ],
        })
      )
      return
    }
    if (request.method === 'POST' && request.url === '/v1/chat/completions') {
      chatBody = await readBody(request)
      response.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
      })
      const chunks = [
        'data: {"choices":[{"delta":{"reasoning_content":"先分析"}}]}\n\n',
        'data: {"choices":[{"delta":{"reasoning":"，再检查"}}]}\n\n',
        'data: {"choices":[{"delta":{"content":"你"}}]}\n\n',
        'data: {"choices":[{"delta":{"content":"好"}}]}\n\n',
        'data: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\n',
        'data: {"choices":[],"usage":{"prompt_tokens":20,"completion_tokens":2,"prompt_tokens_details":{"cached_tokens":5}}}\n\n',
        'data: [DONE]\n\n',
      ]
      for (const chunk of chunks) {
        response.write(chunk.slice(0, Math.max(1, Math.floor(chunk.length / 2))))
        response.write(chunk.slice(Math.max(1, Math.floor(chunk.length / 2))))
      }
      response.end()
      return
    }
    response.writeHead(404, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify({ error: { message: 'Not found' } }))
  })
  const lmStudioPort = await listen(lmStudio)
  t.after(() => new Promise((resolve) => lmStudio.close(resolve)))

  const dataDir = await mkdtemp(path.join(os.tmpdir(), 'chatdeepseek-lm-studio-test-'))
  await writeFile(
    path.join(dataDir, 'settings.json'),
    JSON.stringify({ apiKey: 'deepseek-key', documentParseMode: 'text_recognition' })
  )
  const backend = await startServer({
    host: '127.0.0.1',
    port: 0,
    dataDir,
    distDir: path.resolve('dist'),
  })
  t.after(() => new Promise((resolve) => backend.server.close(resolve)))
  const origin = `http://${backend.host}:${backend.port}`

  const initial = await fetch(`${origin}/api/chat/lm-studio/config`).then((response) =>
    response.json()
  )
  assert.deepEqual(initial, {
    baseUrl: 'http://127.0.0.1:1234/v1',
    model: '',
    contextWindow: 8192,
    supportsImages: false,
    models: [],
    configured: false,
  })

  const invalid = await fetch(`${origin}/api/chat/lm-studio/config`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      baseUrl: 'http://192.168.1.20:1234/v1',
      model: 'local-text-model',
      contextWindow: 8192,
    }),
  })
  assert.equal(invalid.status, 400)
  assert.equal((await invalid.json()).error.code, 'invalid_lm_studio_url')

  const saved = await fetch(`${origin}/api/chat/lm-studio/config`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      baseUrl: `http://127.0.0.1:${lmStudioPort}/v1/`,
      model: 'local-text-model',
      contextWindow: 16_384,
      supportsImages: true,
      models: [
        {
          model: 'local-text-model',
          contextWindow: 16_384,
          supportsImages: true,
        },
        {
          model: 'another-local-model',
          contextWindow: 8192,
          supportsImages: false,
        },
      ],
    }),
  })
  assert.equal(saved.status, 200)
  assert.deepEqual(await saved.json(), {
    baseUrl: `http://127.0.0.1:${lmStudioPort}/v1`,
    model: 'local-text-model',
    contextWindow: 16_384,
    supportsImages: true,
    models: [
      {
        model: 'local-text-model',
        contextWindow: 16_384,
        supportsImages: true,
      },
      {
        model: 'another-local-model',
        contextWindow: 8192,
        supportsImages: false,
      },
    ],
    configured: true,
  })

  const duplicate = await fetch(`${origin}/api/chat/lm-studio/config`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      baseUrl: `http://127.0.0.1:${lmStudioPort}/v1`,
      model: 'local-text-model',
      contextWindow: 16_384,
      supportsImages: true,
      models: [
        {
          model: 'local-text-model',
          contextWindow: 16_384,
          supportsImages: true,
        },
        {
          model: 'local-text-model',
          contextWindow: 8192,
          supportsImages: false,
        },
      ],
    }),
  })
  assert.equal(duplicate.status, 400)
  assert.equal((await duplicate.json()).error.code, 'duplicate_lm_studio_model')

  const models = await fetch(`${origin}/api/chat/lm-studio/models`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ baseUrl: `http://127.0.0.1:${lmStudioPort}/v1` }),
  })
  assert.equal(models.status, 200)
  assert.deepEqual(await models.json(), {
    models: ['local-text-model', 'another-local-model'],
    visionModels: ['local-text-model'],
  })
  assert.equal(modelsRequested, 1)

  const textOnlyWithImage = await fetch(`${origin}/api/chat/lm-studio/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'another-local-model',
      messages: [
        {
          role: 'user',
          content: 'describe',
          images: [
            {
              name: 'pixel.png',
              mimeType: 'image/png',
              dataBase64: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).toString(
                'base64'
              ),
            },
          ],
        },
      ],
    }),
  })
  assert.equal(textOnlyWithImage.status, 400)
  assert.equal((await textOnlyWithImage.json()).error.code, 'lm_studio_images_not_enabled')

  const unconfiguredModel = await fetch(`${origin}/api/chat/lm-studio/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'not-configured',
      messages: [{ role: 'user', content: 'test' }],
    }),
  })
  assert.equal(unconfiguredModel.status, 400)
  assert.equal((await unconfiguredModel.json()).error.code, 'lm_studio_model_not_configured')

  const chat = await fetch(`${origin}/api/chat/lm-studio/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'local-text-model',
      maxTokens: 64,
      reasoningEffort: 'none',
      messages: [
        { role: 'system', content: 'You are a helpful assistant.' },
        {
          role: 'user',
          content: '你好',
          images: [
            {
              name: 'pixel.png',
              mimeType: 'image/png',
              dataBase64: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).toString(
                'base64'
              ),
            },
          ],
        },
      ],
    }),
  })
  assert.equal(chat.status, 200)
  assert.match(chat.headers.get('content-type') ?? '', /text\/event-stream/)
  const events = readEvents(await chat.text())
  assert.deepEqual(events, [
    { event: 'thinking', data: { type: 'thinking', text: '先分析' } },
    { event: 'thinking', data: { type: 'thinking', text: '，再检查' } },
    { event: 'delta', data: { type: 'delta', text: '你' } },
    { event: 'delta', data: { type: 'delta', text: '好' } },
    {
      event: 'usage',
      data: {
        type: 'usage',
        promptTokens: 20,
        completionTokens: 2,
        cachedTokens: 5,
      },
    },
    { event: 'finish', data: { type: 'finish', reason: 'stop' } },
  ])
  assert.deepEqual(Object.keys(chatBody).sort(), [
    'max_tokens',
    'messages',
    'model',
    'reasoning_effort',
    'stream',
    'stream_options',
  ])
  assert.equal(chatBody.max_tokens, 64)
  assert.equal(chatBody.reasoning_effort, 'none')
  assert.equal(chatBody.stream, true)
  assert.equal(chatBody.model, 'local-text-model')
  assert.deepEqual(chatBody.stream_options, { include_usage: true })
  assert.equal(
    chatBody.messages.some((message) => message.role === 'latest_reminder'),
    false
  )
  assert.equal('tools' in chatBody, false)
  assert.equal('safety_check' in chatBody, false)
  assert.equal(Array.isArray(chatBody.messages[1].content), true)
  assert.deepEqual(chatBody.messages[1].content[0], { type: 'text', text: '你好' })
  assert.match(chatBody.messages[1].content[1].image_url.url, /^data:image\/png;base64,/)

  const secondChat = await fetch(`${origin}/api/chat/lm-studio/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'another-local-model',
      messages: [{ role: 'user', content: 'test the second model' }],
    }),
  })
  assert.equal(secondChat.status, 200)
  await secondChat.text()
  assert.equal(chatBody.model, 'another-local-model')

  const stored = JSON.parse(await readFile(path.join(dataDir, 'settings.json'), 'utf8'))
  assert.equal(stored.apiKey, 'deepseek-key')
  assert.equal(stored.documentParseMode, 'text_recognition')
  assert.deepEqual(stored.lmStudio, {
    baseUrl: `http://127.0.0.1:${lmStudioPort}/v1`,
    model: 'local-text-model',
    contextWindow: 16_384,
    supportsImages: true,
    models: [
      {
        model: 'local-text-model',
        contextWindow: 16_384,
        supportsImages: true,
      },
      {
        model: 'another-local-model',
        contextWindow: 8192,
        supportsImages: false,
      },
    ],
  })
})

test('migrates single-model settings and keeps the legacy save format compatible', async (t) => {
  const baseUrl = 'http://127.0.0.1:24680/v1'
  const dataDir = await mkdtemp(path.join(os.tmpdir(), 'chatdeepseek-lm-studio-migration-test-'))
  await writeFile(
    path.join(dataDir, 'settings.json'),
    JSON.stringify({
      lmStudio: {
        baseUrl,
        model: 'legacy-model',
        contextWindow: 16_384,
        supportsImages: true,
      },
    })
  )
  const backend = await startServer({
    host: '127.0.0.1',
    port: 0,
    dataDir,
    distDir: path.resolve('dist'),
  })
  t.after(() => new Promise((resolve) => backend.server.close(resolve)))
  const origin = `http://${backend.host}:${backend.port}`

  const migrated = await fetch(`${origin}/api/chat/lm-studio/config`).then((response) =>
    response.json()
  )
  assert.deepEqual(migrated, {
    baseUrl,
    model: 'legacy-model',
    contextWindow: 16_384,
    supportsImages: true,
    models: [
      {
        model: 'legacy-model',
        contextWindow: 16_384,
        supportsImages: true,
      },
    ],
    configured: true,
  })

  const saved = await fetch(`${origin}/api/chat/lm-studio/config`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      baseUrl,
      model: 'legacy-model',
      contextWindow: 8192,
      supportsImages: false,
    }),
  })
  assert.equal(saved.status, 200)
  assert.deepEqual(await saved.json(), {
    baseUrl,
    model: 'legacy-model',
    contextWindow: 8192,
    supportsImages: false,
    models: [
      {
        model: 'legacy-model',
        contextWindow: 8192,
        supportsImages: false,
      },
    ],
    configured: true,
  })
})

test('reports an interrupted LM Studio stream as a stream error event', async (t) => {
  const lmStudio = http.createServer(async (request, response) => {
    if (request.method === 'GET' && request.url === '/v1/models') {
      response.writeHead(200, { 'Content-Type': 'application/json' })
      response.end(JSON.stringify({ data: [] }))
      return
    }
    if (request.method === 'POST' && request.url === '/v1/chat/completions') {
      await readBody(request)
      response.writeHead(200, { 'Content-Type': 'text/event-stream' })
      response.write('data: {"choices":[{"delta":{"content":"partial"}}]}\n\n')
      response.end()
      return
    }
    response.writeHead(404)
    response.end()
  })
  const lmStudioPort = await listen(lmStudio)
  t.after(() => new Promise((resolve) => lmStudio.close(resolve)))

  const dataDir = await mkdtemp(path.join(os.tmpdir(), 'chatdeepseek-lm-studio-error-test-'))
  await writeFile(
    path.join(dataDir, 'settings.json'),
    JSON.stringify({
      lmStudio: {
        baseUrl: `http://127.0.0.1:${lmStudioPort}/v1`,
        model: 'local-text-model',
        contextWindow: 8192,
      },
    })
  )
  const backend = await startServer({
    host: '127.0.0.1',
    port: 0,
    dataDir,
    distDir: path.resolve('dist'),
  })
  t.after(() => new Promise((resolve) => backend.server.close(resolve)))
  const origin = `http://${backend.host}:${backend.port}`

  const response = await fetch(`${origin}/api/chat/lm-studio/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'local-text-model',
      messages: [{ role: 'user', content: 'test' }],
    }),
  })
  assert.equal(response.status, 200)
  const events = readEvents(await response.text())
  assert.equal(events[0].event, 'delta')
  assert.equal(events[0].data.text, 'partial')
  assert.equal(events[1].event, 'error')
  assert.match(events[1].data.message, /before the response was complete/)
})

test('does not follow an LM Studio redirect away from the configured endpoint', async (t) => {
  let redirectedRequests = 0
  const redirectTarget = http.createServer((_request, response) => {
    redirectedRequests++
    response.writeHead(200, { 'Content-Type': 'text/event-stream' })
    response.end('data: {"choices":[{"delta":{"content":"redirected"}}]}\n\ndata: [DONE]\n\n')
  })
  const targetPort = await listen(redirectTarget)
  t.after(() => new Promise((resolve) => redirectTarget.close(resolve)))

  const redirectingServer = http.createServer((_request, response) => {
    response.writeHead(307, { Location: `http://127.0.0.1:${targetPort}/redirected` })
    response.end()
  })
  const redirectPort = await listen(redirectingServer)
  t.after(() => new Promise((resolve) => redirectingServer.close(resolve)))

  const dataDir = await mkdtemp(path.join(os.tmpdir(), 'chatdeepseek-lm-studio-redirect-test-'))
  await writeFile(
    path.join(dataDir, 'settings.json'),
    JSON.stringify({
      lmStudio: {
        baseUrl: `http://127.0.0.1:${redirectPort}/v1`,
        model: 'local-text-model',
        contextWindow: 8192,
      },
    })
  )
  const backend = await startServer({
    host: '127.0.0.1',
    port: 0,
    dataDir,
    distDir: path.resolve('dist'),
  })
  t.after(() => new Promise((resolve) => backend.server.close(resolve)))
  const origin = `http://${backend.host}:${backend.port}`

  const response = await fetch(`${origin}/api/chat/lm-studio/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'local-text-model',
      messages: [{ role: 'user', content: 'test' }],
    }),
  })
  assert.equal(response.status, 502)
  assert.equal((await response.json()).error.code, 'lm_studio_unavailable')
  assert.equal(redirectedRequests, 0)
})

test('cancels the upstream LM Studio stream when the chat request is stopped', async (t) => {
  let resolveUpstreamClosed
  const upstreamClosed = new Promise((resolve) => {
    resolveUpstreamClosed = resolve
  })
  const lmStudio = http.createServer(async (request, response) => {
    if (request.method === 'POST' && request.url === '/v1/chat/completions') {
      await readBody(request)
      response.writeHead(200, { 'Content-Type': 'text/event-stream' })
      response.write('data: {"choices":[{"delta":{"content":"partial"}}]}\n\n')
      response.once('close', () => resolveUpstreamClosed())
      return
    }
    response.writeHead(404)
    response.end()
  })
  const lmStudioPort = await listen(lmStudio)
  t.after(() => new Promise((resolve) => lmStudio.close(resolve)))

  const dataDir = await mkdtemp(path.join(os.tmpdir(), 'chatdeepseek-lm-studio-cancel-test-'))
  await writeFile(
    path.join(dataDir, 'settings.json'),
    JSON.stringify({
      lmStudio: {
        baseUrl: `http://127.0.0.1:${lmStudioPort}/v1`,
        model: 'local-text-model',
        contextWindow: 8192,
      },
    })
  )
  const backend = await startServer({
    host: '127.0.0.1',
    port: 0,
    dataDir,
    distDir: path.resolve('dist'),
  })
  t.after(() => new Promise((resolve) => backend.server.close(resolve)))
  const origin = `http://${backend.host}:${backend.port}`

  const controller = new AbortController()
  const response = await fetch(`${origin}/api/chat/lm-studio/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'local-text-model',
      messages: [{ role: 'user', content: 'test' }],
    }),
    signal: controller.signal,
  })
  assert.equal(response.status, 200)
  const reader = response.body?.getReader()
  assert.ok(reader)
  const first = await reader.read()
  assert.match(new TextDecoder().decode(first.value), /"text":"partial"/)
  controller.abort()
  await reader.cancel().catch(() => {})
  let timeout
  const cancelled = await Promise.race([
    upstreamClosed.then(() => true),
    new Promise((resolve) => {
      timeout = setTimeout(() => resolve(false), 2_000)
    }),
  ])
  clearTimeout(timeout)
  assert.equal(cancelled, true)
})
