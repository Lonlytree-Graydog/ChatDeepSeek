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
const video = Buffer.from('00000018667479706d703432000000006d70343269736f6d', 'hex')

test('manages media providers and returns image/audio/video without exposing keys', async (t) => {
  const receivedBodies = {
    image: null,
    audio: null,
    minimaxAudio: null,
    video: null,
    zhipuVideo: null,
    minimaxH3Video: null,
  }
  const mockProvider = http.createServer(async (request, response) => {
    const chunks = []
    for await (const _chunk of request) {
      chunks.push(_chunk)
    }
    const requestBody = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')
    if (request.url === '/v1/images/generations') {
      receivedBodies.image = requestBody
      response.writeHead(200, { 'Content-Type': 'application/json' })
      response.end(JSON.stringify({ data: [{ b64_json: png.toString('base64') }] }))
      return
    }
    if (request.url === '/v1/audio/speech') {
      receivedBodies.audio = requestBody
      response.writeHead(200, { 'Content-Type': 'audio/wav' })
      response.end(audio)
      return
    }
    if (request.url === '/v1/t2a_v2') {
      receivedBodies.minimaxAudio = requestBody
      response.writeHead(200, { 'Content-Type': 'application/json' })
      response.end(
        JSON.stringify({
          data: { audio: audio.toString('hex'), status: 2 },
          base_resp: { status_code: 0, status_msg: 'success' },
        })
      )
      return
    }
    if (request.url === '/v1/videos/video-1/content') {
      response.writeHead(200, { 'Content-Type': 'video/mp4' })
      response.end(video)
      return
    }
    if (request.url === '/v1/videos/video-1') {
      response.writeHead(200, { 'Content-Type': 'application/json' })
      response.end(JSON.stringify({ id: 'video-1', status: 'completed' }))
      return
    }
    if (request.url === '/v1/videos/generations' && request.method === 'POST') {
      receivedBodies.zhipuVideo = requestBody
      response.writeHead(200, { 'Content-Type': 'application/json' })
      response.end(
        JSON.stringify({
          id: 'glm-video-1',
          model: 'cogvideox-flash',
          task_status: 'PROCESSING',
          video_result: null,
        })
      )
      return
    }
    if (request.url === '/v1/async-result/glm-video-1') {
      response.writeHead(200, { 'Content-Type': 'application/json' })
      response.end(
        JSON.stringify({
          id: 'glm-video-1',
          model: 'cogvideox-flash',
          task_status: 'SUCCESS',
          video_result: [
            {
              url: `http://${request.headers.host}/v1/glm-video.mp4`,
              cover_image_url: 'https://example.com/cover.jpg',
            },
          ],
        })
      )
      return
    }
    if (request.url === '/v1/glm-video.mp4') {
      response.writeHead(200, { 'Content-Type': 'video/mp4' })
      response.end(video)
      return
    }
    if (request.url === '/v2/video_generation' && request.method === 'POST') {
      receivedBodies.minimaxH3Video = requestBody
      response.writeHead(200, { 'Content-Type': 'application/json' })
      response.end(JSON.stringify({ task_id: 'minimax-h3-task-1' }))
      return
    }
    if (request.url === '/v2/query/video_generation/minimax-h3-task-1') {
      response.writeHead(200, { 'Content-Type': 'application/json' })
      response.end(
        JSON.stringify({
          task: {
            id: 'minimax-h3-task-1',
            status: 'succeeded',
            content: {
              url: `http://${request.headers.host}/v2/minimax-h3-video.mp4`,
            },
          },
        })
      )
      return
    }
    if (request.url === '/v2/minimax-h3-video.mp4') {
      response.writeHead(200, { 'Content-Type': 'video/mp4' })
      response.end(video)
      return
    }
    if (request.url === '/v1/videos' && request.method === 'POST') {
      receivedBodies.video = requestBody
      response.writeHead(200, { 'Content-Type': 'application/json' })
      response.end(JSON.stringify({ id: 'video-1', status: 'completed' }))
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

  const createProvider = async (name, kind, model, advanced = {}) => {
    const response = await fetch(`${origin}/api/media/providers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name,
        kind,
        baseUrl,
        models: [model],
        apiKey: `${kind}-key`,
        ...advanced,
      }),
    })
    assert.equal(response.status, 200)
    return (await response.json()).provider
  }

  const imageProvider = await createProvider('Mock Image', 'image', 'mock-image', {
    imageSize: '768x1344',
  })
  const audioProvider = await createProvider('Mock Audio', 'audio', 'mock-tts', {
    audioFormat: 'wav',
    voices: ['female', 'male'],
    defaultVoice: 'female',
  })
  const minimaxAudioProvider = await createProvider(
    'MiniMax Audio',
    'audio',
    'speech-2.8-hd',
    {
      audioFormat: 'mp3',
      voices: ['female-shaonv', 'male-qn-jingying'],
      defaultVoice: 'female-shaonv',
    }
  )
  const glmProvider = await createProvider('GLM', 'audio', 'glm-tts', {
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
  })
  assert.equal(glmProvider.audioFormat, 'wav')
  assert.equal(glmProvider.defaultVoice, 'female')
  assert.deepEqual(glmProvider.voices, ['female'])
  const videoProvider = await createProvider('Mock Video', 'video', 'mock-video', {
    videoSize: '720x1280',
    videoDuration: '8',
    videoFormat: 'webm',
  })
  const zhipuVideoProvider = await createProvider('GLM Video', 'video', 'cogvideox-flash', {
    videoSize: '1280x720',
    videoDuration: '8',
    videoFormat: 'mp4',
  })
  const minimaxVideoProvider = await createProvider(
    'MiniMax Video',
    'video',
    'MiniMax-H3-Lite',
    {
      baseUrl: `http://127.0.0.1:${mockAddress.port}/v2`,
      videoSize: '1280x720',
      videoDuration: '8',
      videoFormat: 'mp4',
    }
  )

  const providersResponse = await fetch(`${origin}/api/media/providers`)
  const providers = await providersResponse.json()
  assert.equal(providers.providers.length, 7)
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
    }),
  })
  assert.equal(imageResponse.status, 200)
  assert.match(imageResponse.headers.get('content-type') ?? '', /^image\/png/)
  assert.deepEqual(Buffer.from(await imageResponse.arrayBuffer()), png)
  assert.equal(receivedBodies.image.size, '768x1344')
  assert.equal('n' in receivedBodies.image, false)

  const resizedImageResponse = await fetch(`${origin}/api/media/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      providerId: imageProvider.id,
      model: 'mock-image',
      kind: 'image',
      prompt: 'a portrait test image',
      size: '1024x1536',
    }),
  })
  assert.equal(resizedImageResponse.status, 200)
  await resizedImageResponse.arrayBuffer()
  assert.equal(receivedBodies.image.size, '1024x1536')

  const audioResponse = await fetch(`${origin}/api/media/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      providerId: audioProvider.id,
      model: 'mock-tts',
      kind: 'audio',
      prompt: 'hello from the test',
      voice: 'male',
    }),
  })
  assert.equal(audioResponse.status, 200)
  assert.match(audioResponse.headers.get('content-type') ?? '', /^audio\/wav/)
  assert.deepEqual(Buffer.from(await audioResponse.arrayBuffer()), audio)
  assert.equal(receivedBodies.audio.voice, 'male')
  assert.equal(receivedBodies.audio.response_format, 'wav')

  const minimaxAudioResponse = await fetch(`${origin}/api/media/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      providerId: minimaxAudioProvider.id,
      model: 'speech-2.8-hd',
      kind: 'audio',
      prompt: 'MiniMax native speech test',
      voice: 'male-qn-jingying',
    }),
  })
  assert.equal(minimaxAudioResponse.status, 200)
  assert.match(minimaxAudioResponse.headers.get('content-type') ?? '', /^audio\/mpeg/)
  assert.deepEqual(Buffer.from(await minimaxAudioResponse.arrayBuffer()), audio)
  assert.equal(receivedBodies.minimaxAudio.model, 'speech-2.8-hd')
  assert.equal(receivedBodies.minimaxAudio.text, 'MiniMax native speech test')
  assert.equal(receivedBodies.minimaxAudio.stream, false)
  assert.equal(receivedBodies.minimaxAudio.voice_setting.voice_id, 'male-qn-jingying')
  assert.equal(receivedBodies.minimaxAudio.audio_setting.format, 'mp3')

  const videoResponse = await fetch(`${origin}/api/media/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      providerId: videoProvider.id,
      model: 'mock-video',
      kind: 'video',
      prompt: 'a short moving landscape',
      size: '1792x1024',
    }),
  })
  assert.equal(videoResponse.status, 200)
  assert.match(videoResponse.headers.get('content-type') ?? '', /^video\/mp4/)
  assert.deepEqual(Buffer.from(await videoResponse.arrayBuffer()), video)
  assert.equal(receivedBodies.video.model, 'mock-video')
  assert.equal(receivedBodies.video.size, '1792x1024')
  assert.equal(receivedBodies.video.seconds, '8')
  assert.equal(receivedBodies.video.format, 'webm')

  const zhipuVideoResponse = await fetch(`${origin}/api/media/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      providerId: zhipuVideoProvider.id,
      model: 'cogvideox-flash',
      kind: 'video',
      prompt: 'a short moving landscape',
      size: '720x480',
    }),
  })
  assert.equal(zhipuVideoResponse.status, 200)
  assert.match(zhipuVideoResponse.headers.get('content-type') ?? '', /^video\/mp4/)
  assert.deepEqual(Buffer.from(await zhipuVideoResponse.arrayBuffer()), video)
  assert.equal(receivedBodies.zhipuVideo.model, 'cogvideox-flash')
  assert.equal(receivedBodies.zhipuVideo.size, '720x480')
  assert.equal(receivedBodies.zhipuVideo.duration, 8)

  const minimaxVideoResponse = await fetch(`${origin}/api/media/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      providerId: minimaxVideoProvider.id,
      model: 'MiniMax-H3-Lite',
      kind: 'video',
      prompt: 'a short moving landscape',
      size: '720x1280',
    }),
  })
  assert.equal(minimaxVideoResponse.status, 200)
  assert.match(minimaxVideoResponse.headers.get('content-type') ?? '', /^video\/mp4/)
  assert.deepEqual(Buffer.from(await minimaxVideoResponse.arrayBuffer()), video)
  assert.equal(receivedBodies.minimaxH3Video.model, 'MiniMax-H3-Lite')
  assert.deepEqual(receivedBodies.minimaxH3Video.content, [
    { type: 'text', text: 'a short moving landscape' },
  ])
  assert.equal(receivedBodies.minimaxH3Video.resolution, '768P')
  assert.equal(receivedBodies.minimaxH3Video.duration, 8)
  assert.equal(receivedBodies.minimaxH3Video.ratio, '9:16')

  const stored = JSON.parse(await readFile(path.join(dataDir, 'settings.json'), 'utf8'))
  assert.equal(stored.apiKey, 'deepseek-key')
  assert.equal(stored.mediaProviders.length, 7)
})
