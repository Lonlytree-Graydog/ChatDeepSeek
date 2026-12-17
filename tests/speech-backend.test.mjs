import assert from 'node:assert/strict'
import { mkdtemp, readFile, writeFile } from 'node:fs/promises'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { WebSocketServer } from 'ws'
import { startServer } from '../server.js'

const makeWav = (samples) => {
  const wav = Buffer.alloc(44 + samples.length * 2)
  wav.write('RIFF', 0, 'ascii')
  wav.writeUInt32LE(wav.length - 8, 4)
  wav.write('WAVE', 8, 'ascii')
  wav.write('fmt ', 12, 'ascii')
  wav.writeUInt32LE(16, 16)
  wav.writeUInt16LE(1, 20)
  wav.writeUInt16LE(1, 22)
  wav.writeUInt32LE(16_000, 24)
  wav.writeUInt32LE(32_000, 28)
  wav.writeUInt16LE(2, 32)
  wav.writeUInt16LE(16, 34)
  wav.write('data', 36, 'ascii')
  wav.writeUInt32LE(samples.length * 2, 40)
  samples.forEach((sample, index) => wav.writeInt16LE(sample, 44 + index * 2))
  return wav
}

const listen = async (server) => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  assert.equal(typeof address, 'object')
  return address.port
}

test('routes speech recognition locally without a cloud fallback', async (t) => {
  let cloudRequests = 0
  let cloudAuthorization = ''
  let cloudBody = ''
  let openAIAuthorization = ''
  let openAIBody = ''
  const cloud = http.createServer(async (request, response) => {
    cloudRequests++
    cloudAuthorization = request.headers.authorization || ''
    const chunks = []
    for await (const chunk of request) {
      chunks.push(chunk)
    }
    cloudBody = Buffer.concat(chunks).toString('latin1')
    if (request.url === '/v1/tools/asr' && request.method === 'POST') {
      response.writeHead(200, { 'Content-Type': 'application/json' })
      response.end(JSON.stringify({ text: '云端识别结果' }))
      return
    }
    if (request.url === '/v1/audio/transcriptions' && request.method === 'POST') {
      openAIAuthorization = request.headers.authorization || ''
      openAIBody = Buffer.concat(chunks).toString('latin1')
      response.writeHead(200, { 'Content-Type': 'application/json' })
      response.end(JSON.stringify({ text: '兼容 API 识别结果' }))
      return
    }
    response.writeHead(404)
    response.end()
  })
  const cloudPort = await listen(cloud)
  t.after(() => new Promise((resolve) => cloud.close(resolve)))

  const received = []
  const local = new WebSocketServer({
    host: '127.0.0.1',
    port: 0,
    handleProtocols: (protocols) => (protocols.has('binary') ? 'binary' : false),
  })
  await new Promise((resolve) =>
    local.once('listening', () => {
      resolve()
    })
  )
  local.on('connection', (socket) => {
    const audio = []
    let messages = 0
    socket.on('message', (raw) => {
      const message = JSON.parse(raw.toString('utf8'))
      messages++
      if (message.is_final) {
        received.push({
          protocol: socket.protocol,
          audio: Buffer.concat(audio),
          messages,
          source: message.source,
          segDuration: message.seg_duration,
          overlap: message.seg_overlap,
        })
        socket.send(
          JSON.stringify({
            task_id: message.task_id,
            is_final: false,
            text: '中间结果',
          })
        )
        socket.send(
          JSON.stringify({
            task_id: message.task_id,
            is_final: true,
            text: '本机识别结果',
          })
        )
        return
      }
      audio.push(Buffer.from(message.data, 'base64'))
    })
  })
  t.after(() => new Promise((resolve) => local.close(resolve)))
  const localAddress = local.address()
  assert.equal(typeof localAddress, 'object')

  const dataDir = await mkdtemp(path.join(os.tmpdir(), 'chatdeepseek-speech-test-'))
  await writeFile(path.join(dataDir, 'settings.json'), JSON.stringify({ apiKey: 'deepseek-key' }))
  const backend = await startServer({
    host: '127.0.0.1',
    port: 0,
    dataDir,
    distDir: path.resolve('dist'),
    upstreamOrigin: `http://127.0.0.1:${cloudPort}`,
  })
  t.after(() => new Promise((resolve) => backend.server.close(resolve)))
  const origin = `http://${backend.host}:${backend.port}`

  const initialConfig = await fetch(`${origin}/api/speech/config`).then((response) =>
    response.json()
  )
  assert.deepEqual(initialConfig, {
    provider: 'deepseek',
    capsWriterUrl: 'ws://127.0.0.1:6016',
    openAICompatibleBaseUrl: '',
    openAICompatibleModel: '',
    openAICompatibleApiKeyConfigured: false,
  })

  const invalidConfig = await fetch(`${origin}/api/speech/config`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      provider: 'capsWriter',
      capsWriterUrl: 'ws://192.168.1.20:6016',
    }),
  })
  assert.equal(invalidConfig.status, 400)
  assert.equal((await invalidConfig.json()).error.code, 'invalid_speech_service_url')

  const localUrl = `ws://127.0.0.1:${localAddress.port}`
  const savedConfig = await fetch(`${origin}/api/speech/config`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ provider: 'capsWriter', capsWriterUrl: localUrl }),
  })
  assert.equal(savedConfig.status, 200)
  assert.deepEqual(await savedConfig.json(), {
    provider: 'capsWriter',
    capsWriterUrl: localUrl,
    openAICompatibleBaseUrl: '',
    openAICompatibleModel: '',
    openAICompatibleApiKeyConfigured: false,
  })

  const wav = makeWav([-32_768, -16_384, 0, 16_384, 32_767])
  const localResponse = await fetch(`${origin}/api/speech/transcribe`, {
    method: 'POST',
    headers: { 'Content-Type': 'audio/wav' },
    body: wav,
  })
  assert.equal(localResponse.status, 200)
  assert.deepEqual(await localResponse.json(), { text: '本机识别结果' })
  assert.equal(cloudRequests, 0)
  assert.equal(received.length, 1)
  assert.equal(received[0].protocol, 'binary')
  assert.equal(received[0].source, 'mic')
  assert.equal(received[0].segDuration, 60)
  assert.equal(received[0].overlap, 4)
  assert.ok(received[0].messages >= 2)
  assert.equal(received[0].audio.length, 5 * 4)
  const decoded = Array.from({ length: 5 }, (_, index) => received[0].audio.readFloatLE(index * 4))
  const expected = [-1, -0.5, 0, 16384 / 32767, 1]
  expected.forEach((sample, index) => {
    assert.ok(Math.abs(decoded[index] - sample) < 1e-6)
  })

  const unavailableConfig = await fetch(`${origin}/api/speech/config`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ provider: 'capsWriter', capsWriterUrl: 'ws://127.0.0.1:1' }),
  })
  assert.equal(unavailableConfig.status, 200)
  const unavailable = await fetch(`${origin}/api/speech/transcribe`, {
    method: 'POST',
    headers: { 'Content-Type': 'audio/wav' },
    body: wav,
  })
  assert.equal(unavailable.status, 502)
  assert.equal((await unavailable.json()).error.code, 'speech_service_unavailable')
  assert.equal(cloudRequests, 0)

  const cloudConfig = await fetch(`${origin}/api/speech/config`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ provider: 'deepseek', capsWriterUrl: localUrl }),
  })
  assert.equal(cloudConfig.status, 200)
  const cloudResponse = await fetch(`${origin}/api/speech/transcribe`, {
    method: 'POST',
    headers: { 'Content-Type': 'audio/wav' },
    body: wav,
  })
  assert.equal(cloudResponse.status, 200)
  assert.deepEqual(await cloudResponse.json(), { text: '云端识别结果' })
  assert.equal(cloudRequests, 1)
  assert.equal(cloudAuthorization, 'Bearer deepseek-key')
  assert.match(cloudBody, /filename="recording\.wav"/)

  const incompleteOpenAI = await fetch(`${origin}/api/speech/config`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      provider: 'openAICompatible',
      capsWriterUrl: localUrl,
      openAICompatibleBaseUrl: `http://127.0.0.1:${cloudPort}/v1`,
      openAICompatibleModel: 'whisper-test',
    }),
  })
  assert.equal(incompleteOpenAI.status, 400)
  assert.equal((await incompleteOpenAI.json()).error.code, 'invalid_speech_provider_settings')

  const invalidCloudUrl = await fetch(`${origin}/api/speech/config`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      provider: 'openAICompatible',
      capsWriterUrl: localUrl,
      openAICompatibleBaseUrl: 'ftp://speech.example.com/v1',
      openAICompatibleModel: 'whisper-test',
      openAICompatibleApiKey: 'openai-key',
    }),
  })
  assert.equal(invalidCloudUrl.status, 400)
  assert.equal((await invalidCloudUrl.json()).error.code, 'invalid_speech_service_url')

  const openAIBaseUrl = `http://127.0.0.1:${cloudPort}/v1`
  const openAIConfig = await fetch(`${origin}/api/speech/config`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      provider: 'openAICompatible',
      capsWriterUrl: localUrl,
      openAICompatibleBaseUrl: openAIBaseUrl,
      openAICompatibleModel: 'whisper-test',
      openAICompatibleApiKey: 'openai-key',
    }),
  })
  assert.equal(openAIConfig.status, 200)
  const publicOpenAIConfig = await openAIConfig.json()
  assert.deepEqual(publicOpenAIConfig, {
    provider: 'openAICompatible',
    capsWriterUrl: localUrl,
    openAICompatibleBaseUrl: openAIBaseUrl,
    openAICompatibleModel: 'whisper-test',
    openAICompatibleApiKeyConfigured: true,
  })
  assert.equal(JSON.stringify(publicOpenAIConfig).includes('openai-key'), false)

  const openAIResponse = await fetch(`${origin}/api/speech/transcribe`, {
    method: 'POST',
    headers: { 'Content-Type': 'audio/wav' },
    body: wav,
  })
  assert.equal(openAIResponse.status, 200)
  assert.deepEqual(await openAIResponse.json(), { text: '兼容 API 识别结果' })
  assert.equal(cloudRequests, 2)
  assert.equal(openAIAuthorization, 'Bearer openai-key')
  assert.match(openAIBody, /filename="recording\.wav"/)
  assert.match(openAIBody, /name="model"/)
  assert.match(openAIBody, /whisper-test/)

  const stored = JSON.parse(await readFile(path.join(dataDir, 'settings.json'), 'utf8'))
  assert.equal(stored.apiKey, 'deepseek-key')
  assert.deepEqual(stored.speechRecognition, {
    provider: 'openAICompatible',
    capsWriterUrl: localUrl,
    openAICompatible: {
      baseUrl: openAIBaseUrl,
      model: 'whisper-test',
      apiKey: 'openai-key',
    },
  })
})
