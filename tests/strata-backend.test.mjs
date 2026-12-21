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

test('configures Strata separately, discovers capabilities, and routes chat with its key', async (t) => {
  let modelsRequest = null
  let chatRequest = null
  let requestNumber = 0
  const strata = http.createServer(async (request, response) => {
    if (request.method === 'GET' && request.url === '/v1/models') {
      requestNumber++
      modelsRequest = {
        authorization: request.headers.authorization,
        number: requestNumber,
      }
      response.writeHead(200, { 'Content-Type': 'application/json' })
      response.end(
        JSON.stringify({
          object: 'list',
          data: [
            {
              id: 'strata-vision',
              context_length: 32_768,
              limit: { context: 16_384, output: 15_872 },
              architecture: { input_modalities: ['text', 'image'] },
            },
            {
              id: 'strata-text',
              max_model_len: 8192,
              architecture: { input_modalities: ['text'] },
            },
          ],
        })
      )
      return
    }
    if (request.method === 'POST' && request.url === '/v1/chat/completions') {
      chatRequest = {
        authorization: request.headers.authorization,
        body: await readBody(request),
      }
      response.writeHead(200, { 'Content-Type': 'text/event-stream' })
      response.write('data: {"choices":[{"delta":{"reasoning_content":"先核对"}}]}\n\n')
      response.write('data: {"choices":[{"delta":{"content":"Strata"}}]}\n\n')
      response.write('data: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\n')
      response.write(
        'data: {"choices":[],"usage":{"prompt_tokens":18,"completion_tokens":3,"prompt_tokens_details":{"cached_tokens":4}}}\n\n'
      )
      response.end('data: [DONE]\n\n')
      return
    }
    response.writeHead(404)
    response.end()
  })
  const strataPort = await listen(strata)
  t.after(() => new Promise((resolve) => strata.close(resolve)))

  const dataDir = await mkdtemp(path.join(os.tmpdir(), 'chatdeepseek-strata-test-'))
  await writeFile(path.join(dataDir, 'settings.json'), JSON.stringify({ apiKey: 'deepseek-key' }))
  const backend = await startServer({
    host: '127.0.0.1',
    port: 0,
    dataDir,
    distDir: path.resolve('dist'),
  })
  t.after(() => new Promise((resolve) => backend.server.close(resolve)))
  const origin = `http://${backend.host}:${backend.port}`

  const initial = await fetch(`${origin}/api/chat/strata/config`).then((response) =>
    response.json()
  )
  assert.deepEqual(initial, {
    baseUrl: 'http://127.0.0.1:8080/v1',
    model: '',
    contextWindow: 8192,
    supportsImages: false,
    models: [],
    configured: false,
    apiKeyConfigured: false,
  })

  const invalid = await fetch(`${origin}/api/chat/strata/config`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      baseUrl: 'http://192.168.1.20:8080/v1',
      model: 'strata-vision',
      contextWindow: 16_384,
    }),
  })
  assert.equal(invalid.status, 400)
  assert.equal((await invalid.json()).error.code, 'invalid_strata_url')

  const saved = await fetch(`${origin}/api/chat/strata/config`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      baseUrl: `http://127.0.0.1:${strataPort}/v1/`,
      apiKey: ' strata-secret ',
      model: 'strata-vision',
      contextWindow: 16_384,
      supportsImages: true,
      models: [
        {
          model: 'strata-vision',
          contextWindow: 16_384,
          supportsImages: true,
        },
        {
          model: 'strata-text',
          contextWindow: 8192,
          supportsImages: false,
        },
      ],
    }),
  })
  assert.equal(saved.status, 200)
  const savedBody = await saved.json()
  assert.equal(savedBody.apiKeyConfigured, true)
  assert.equal('apiKey' in savedBody, false)
  assert.equal(savedBody.baseUrl, `http://127.0.0.1:${strataPort}/v1`)

  const models = await fetch(`${origin}/api/chat/strata/models`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ baseUrl: `http://127.0.0.1:${strataPort}/v1` }),
  })
  assert.equal(models.status, 200)
  assert.deepEqual(await models.json(), {
    models: [
      {
        model: 'strata-vision',
        contextWindow: 16_384,
        supportsImages: true,
      },
      {
        model: 'strata-text',
        contextWindow: 8192,
        supportsImages: false,
      },
    ],
  })
  assert.equal(modelsRequest.authorization, 'Bearer strata-secret')

  const chat = await fetch(`${origin}/api/chat/strata/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'strata-vision',
      maxTokens: 64,
      reasoningEffort: 'none',
      messages: [{ role: 'user', content: '你好' }],
    }),
  })
  assert.equal(chat.status, 200)
  assert.deepEqual(readEvents(await chat.text()), [
    { event: 'thinking', data: { type: 'thinking', text: '先核对' } },
    { event: 'delta', data: { type: 'delta', text: 'Strata' } },
    {
      event: 'usage',
      data: {
        type: 'usage',
        promptTokens: 18,
        completionTokens: 3,
        cachedTokens: 4,
      },
    },
    { event: 'finish', data: { type: 'finish', reason: 'stop' } },
  ])
  assert.equal(chatRequest.authorization, 'Bearer strata-secret')
  assert.equal(chatRequest.body.stream, true)
  assert.equal(chatRequest.body.max_tokens, 64)
  assert.equal(chatRequest.body.reasoning_effort, 'none')
  assert.deepEqual(chatRequest.body.stream_options, { include_usage: true })
  assert.equal('tools' in chatRequest.body, false)

  const stored = JSON.parse(await readFile(path.join(dataDir, 'settings.json'), 'utf8'))
  assert.equal(stored.apiKey, 'deepseek-key')
  assert.equal(stored.strata.apiKey, 'strata-secret')
  assert.equal(stored.lmStudio, undefined)
})

test('removes a saved Strata key and falls back to the provider-neutral API', async (t) => {
  let authorization = 'missing'
  const strata = http.createServer((request, response) => {
    if (request.method === 'POST' && request.url === '/v1/chat/completions') {
      authorization = request.headers.authorization ?? 'none'
      response.writeHead(200, { 'Content-Type': 'text/event-stream' })
      response.write('data: {"choices":[{"delta":{"content":"ok"}}]}\n\n')
      response.end('data: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n')
      return
    }
    response.writeHead(404)
    response.end()
  })
  const strataPort = await listen(strata)
  t.after(() => new Promise((resolve) => strata.close(resolve)))
  const dataDir = await mkdtemp(path.join(os.tmpdir(), 'chatdeepseek-strata-key-test-'))
  const baseUrl = `http://127.0.0.1:${strataPort}/v1`
  await writeFile(
    path.join(dataDir, 'settings.json'),
    JSON.stringify({
      strata: {
        baseUrl,
        apiKey: 'old-secret',
        model: 'local',
        contextWindow: 8192,
        models: [{ model: 'local', contextWindow: 8192, supportsImages: false }],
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

  const cleared = await fetch(`${origin}/api/chat/strata/config`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      baseUrl,
      clearApiKey: true,
      model: 'local',
      contextWindow: 8192,
      supportsImages: false,
      models: [{ model: 'local', contextWindow: 8192, supportsImages: false }],
    }),
  })
  assert.equal(cleared.status, 200)
  assert.equal((await cleared.json()).apiKeyConfigured, false)

  const chat = await fetch(`${origin}/api/chat/strata/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'local',
      messages: [{ role: 'user', content: 'test' }],
    }),
  })
  assert.equal(chat.status, 200)
  await chat.text()
  assert.equal(authorization, 'none')
})
