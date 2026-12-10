import assert from 'node:assert/strict'
import { mkdtemp, readFile } from 'node:fs/promises'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { startServer } from '../server.js'

const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZfS8AAAAASUVORK5CYII=',
  'base64'
)

test('generates an image through the isolated ComfyUI adapter', async (t) => {
  let submitted
  const mockComfy = http.createServer(async (request, response) => {
    const chunks = []
    for await (const chunk of request) {
      chunks.push(chunk)
    }
    if (request.url === '/prompt' && request.method === 'POST') {
      submitted = JSON.parse(Buffer.concat(chunks).toString('utf8'))
      response.writeHead(200, { 'Content-Type': 'application/json' })
      response.end(
        JSON.stringify({
          prompt_id: 'comfy-prompt-1',
          number: 1,
          node_errors: {},
        })
      )
      return
    }
    if (request.url === '/system_stats') {
      response.writeHead(200, { 'Content-Type': 'application/json' })
      response.end(JSON.stringify({ system: { os: 'test' }, devices: [] }))
      return
    }
    if (request.url === '/history/comfy-prompt-1') {
      response.writeHead(200, { 'Content-Type': 'application/json' })
      response.end(
        JSON.stringify({
          'comfy-prompt-1': {
            outputs: {
              9: {
                images: [{ filename: 'result.png', subfolder: '', type: 'output' }],
              },
            },
          },
        })
      )
      return
    }
    if (request.url?.startsWith('/view?')) {
      response.writeHead(200, { 'Content-Type': 'image/png' })
      response.end(png)
      return
    }
    response.writeHead(404)
    response.end()
  })
  await new Promise((resolve) => mockComfy.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise((resolve) => mockComfy.close(resolve)))

  const address = mockComfy.address()
  assert.equal(typeof address, 'object')
  const comfyUrl = `http://127.0.0.1:${address.port}`
  const dataDir = await mkdtemp(path.join(os.tmpdir(), 'chatdeepseek-comfyui-test-'))
  const backend = await startServer({
    host: '127.0.0.1',
    port: 0,
    dataDir,
    distDir: path.resolve('dist'),
  })
  t.after(() => new Promise((resolve) => backend.server.close(resolve)))
  const origin = `http://${backend.host}:${backend.port}`

  const saved = await fetch(`${origin}/api/media/comfyui`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ baseUrl: comfyUrl }),
  })
  assert.equal(saved.status, 200)
  const connection = await fetch(`${origin}/api/media/comfyui/status`)
  assert.equal(connection.status, 200)
  const connectionBody = await connection.json()
  assert.equal(connectionBody.connected, true)
  assert.equal(connectionBody.baseUrl, comfyUrl)

  const workflow = {
    3: {
      class_type: 'KSampler',
      inputs: { seed: 1, steps: 20 },
    },
    5: {
      class_type: 'EmptyLatentImage',
      inputs: { width: 512, height: 512, batch_size: 1 },
    },
    6: {
      class_type: 'CLIPTextEncode',
      inputs: { text: 'old prompt' },
      _meta: { title: 'Positive Prompt' },
    },
    9: {
      class_type: 'SaveImage',
      inputs: { filename_prefix: 'ChatDeepSeek' },
    },
  }
  const imported = await fetch(`${origin}/api/media/comfyui/workflows`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Text to image', workflow, baseUrl: comfyUrl }),
  })
  assert.equal(imported.status, 200)
  const importedBody = await imported.json()
  const workflowId = importedBody.workflow.id
  assert.equal(typeof workflowId, 'string')

  const config = await (await fetch(`${origin}/api/media/comfyui`)).json()
  assert.equal(config.onlyTextToImage, true)
  assert.equal(config.configured, true)
  assert.equal(JSON.stringify(config).includes('CLIPTextEncode'), false)

  const generated = await fetch(`${origin}/api/media/comfyui/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      workflowId,
      prompt: 'a red fox in snow',
      size: '640x960',
    }),
  })
  assert.equal(generated.status, 200)
  assert.match(generated.headers.get('content-type') ?? '', /^image\/png/)
  assert.deepEqual(Buffer.from(await generated.arrayBuffer()), png)

  assert.equal(submitted.prompt['6'].inputs.text, 'a red fox in snow')
  assert.equal(submitted.prompt['5'].inputs.width, 640)
  assert.equal(submitted.prompt['5'].inputs.height, 960)
  assert.notEqual(submitted.prompt['3'].inputs.seed, 1)

  const stored = JSON.parse(await readFile(path.join(dataDir, 'comfyui.json'), 'utf8'))
  assert.equal(stored.baseUrl, comfyUrl)
  assert.equal(stored.workflows.length, 1)
  assert.equal(stored.workflows[0].workflow['6'].class_type, 'CLIPTextEncode')

  const deleted = await fetch(
    `${origin}/api/media/comfyui/workflows/${encodeURIComponent(workflowId)}`,
    { method: 'DELETE' }
  )
  assert.equal(deleted.status, 200)
  assert.deepEqual((await deleted.json()).workflows, [])
})

test('rejects only when ComfyUI returns actual node errors', async (t) => {
  let historyRequests = 0
  const mockComfy = http.createServer(async (request, response) => {
    for await (const chunk of request) {
      void chunk
    }
    if (request.url === '/prompt' && request.method === 'POST') {
      response.writeHead(400, { 'Content-Type': 'application/json' })
      response.end(
        JSON.stringify({
          error: {
            type: 'prompt_outputs_failed_validation',
            message: 'Prompt outputs failed validation',
          },
          node_errors: {
            6: {
              errors: [
                {
                  message: 'Required input is missing',
                  details: 'text: required',
                },
              ],
            },
          },
        })
      )
      return
    }
    if (request.url?.startsWith('/history/')) {
      historyRequests += 1
    }
    response.writeHead(404)
    response.end()
  })
  await new Promise((resolve) => mockComfy.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise((resolve) => mockComfy.close(resolve)))

  const address = mockComfy.address()
  assert.equal(typeof address, 'object')
  const comfyUrl = `http://127.0.0.1:${address.port}`
  const dataDir = await mkdtemp(path.join(os.tmpdir(), 'chatdeepseek-comfyui-reject-test-'))
  const backend = await startServer({
    host: '127.0.0.1',
    port: 0,
    dataDir,
    distDir: path.resolve('dist'),
  })
  t.after(() => new Promise((resolve) => backend.server.close(resolve)))
  const origin = `http://${backend.host}:${backend.port}`

  const workflow = {
    6: {
      class_type: 'CLIPTextEncode',
      inputs: { text: '{{prompt}}' },
      _meta: { title: 'Positive Prompt' },
    },
    9: {
      class_type: 'PreviewImage',
      inputs: { images: ['6', 0] },
    },
  }
  const imported = await fetch(`${origin}/api/media/comfyui/workflows`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Rejected workflow', workflow, baseUrl: comfyUrl }),
  })
  assert.equal(imported.status, 200)
  const workflowId = (await imported.json()).workflow.id

  const generated = await fetch(`${origin}/api/media/comfyui/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      workflowId,
      prompt: 'an invalid node test',
    }),
  })
  assert.equal(generated.status, 400)
  const body = await generated.json()
  assert.equal(body.error.code, 'comfyui_workflow_rejected')
  assert.match(body.error.message, /Prompt outputs failed validation/)
  assert.match(body.error.message, /node 6: Required input is missing: text: required/)
  assert.equal(historyRequests, 0)

  const connection = await fetch(`${origin}/api/media/comfyui/status`)
  assert.equal(connection.status, 200)
  const connectionBody = await connection.json()
  assert.equal(connectionBody.connected, false)
  assert.match(connectionBody.error, /HTTP 404/)
})
