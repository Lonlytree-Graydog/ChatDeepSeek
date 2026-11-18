import { createReadStream } from 'node:fs'
import { access, mkdir, readFile, writeFile } from 'node:fs/promises'
import http from 'node:http'
import path from 'node:path'
import { Readable } from 'node:stream'
import { fileURLToPath } from 'node:url'

const ROOT = path.dirname(fileURLToPath(import.meta.url))
const DEFAULT_DIST_DIR = path.join(ROOT, 'dist')
const DEFAULT_DATA_DIR = path.join(ROOT, '.data')
const DEFAULT_UPSTREAM_ORIGIN = 'https://api.deepseek.com'
const DEFAULT_API_KEY_PATH = '/api/config/key'
const MAX_CONFIG_BODY = 32 * 1024

const runtime = {
  distDir: DEFAULT_DIST_DIR,
  dataDir: DEFAULT_DATA_DIR,
  configFile: path.join(DEFAULT_DATA_DIR, 'settings.json'),
  upstreamOrigin: DEFAULT_UPSTREAM_ORIGIN,
  apiKeyPath: DEFAULT_API_KEY_PATH,
}

const MIME_TYPES = {
  '.css': 'text/css; charset=utf-8',
  '.gif': 'image/gif',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ttf': 'font/ttf',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
}

const HOP_BY_HOP_HEADERS = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
])

const LOCAL_ONLY_REQUEST_HEADERS = new Set([
  'authorization',
  'cookie',
  'host',
  'origin',
  'referer',
  'x-api-key',
])

const sendJson = (response, status, body) => {
  const payload = JSON.stringify(body)
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload),
    'Cache-Control': 'no-store',
  })
  response.end(payload)
}

const sendError = (response, status, message, code) =>
  sendJson(response, status, {
    error: {
      message,
      type: status === 401 ? 'authentication_error' : 'api_error',
      code,
    },
  })

const readJsonBody = async (request) => {
  const chunks = []
  let size = 0
  for await (const chunk of request) {
    size += chunk.length
    if (size > MAX_CONFIG_BODY) {
      throw new Error('Request body is too large')
    }
    chunks.push(chunk)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

const readStoredKey = async () => {
  try {
    const config = JSON.parse(await readFile(runtime.configFile, 'utf8'))
    return typeof config.apiKey === 'string' && config.apiKey.trim()
      ? config.apiKey.trim()
      : null
  } catch {
    return null
  }
}

const readApiKey = async () => (await readStoredKey()) || process.env.DEEPSEEK_API_KEY?.trim() || null

const saveApiKey = async (apiKey) => {
  await mkdir(runtime.dataDir, { recursive: true })
  await writeFile(runtime.configFile, `${JSON.stringify({ apiKey }, null, 2)}\n`, {
    encoding: 'utf8',
    mode: 0o600,
  })
}

const verifyApiKey = async (apiKey) => {
  try {
    const response = await fetch(`${runtime.upstreamOrigin}/models`, {
      headers: { Authorization: `Bearer ${apiKey}` },
    })
    if (response.ok) {
      await response.body?.cancel()
      return null
    }
    return response
  } catch {
    return new Response(
      JSON.stringify({
        error: {
          message: 'Unable to reach DeepSeek API. Check the local server network and try again.',
          type: 'network_error',
          code: 'upstream_network',
        },
      }),
      { status: 502, headers: { 'Content-Type': 'application/json; charset=utf-8' } }
    )
  }
}

const handleApiKey = async (request, response) => {
  if (request.method === 'GET') {
    sendJson(response, 200, {
      configured: Boolean(await readApiKey()),
    })
    return
  }
  if (request.method !== 'POST') {
    response.setHeader('Allow', 'GET, POST')
    sendError(response, 405, 'Method not allowed', 'method_not_allowed')
    return
  }
  if (!request.headers['content-type']?.toLowerCase().includes('application/json')) {
    sendError(response, 415, 'Expected application/json', 'unsupported_media_type')
    return
  }

  let apiKey
  try {
    const body = await readJsonBody(request)
    apiKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : ''
  } catch {
    sendError(response, 400, 'Invalid JSON body', 'invalid_request')
    return
  }
  if (!apiKey) {
    sendError(response, 400, 'API Key is required', 'api_key_required')
    return
  }

  const rejected = await verifyApiKey(apiKey)
  if (rejected) {
    const payload = Buffer.from(await rejected.arrayBuffer())
    response.writeHead(rejected.status, {
      'Content-Type': rejected.headers.get('content-type') || 'application/json; charset=utf-8',
      'Content-Length': payload.length,
      'Cache-Control': 'no-store',
    })
    response.end(payload)
    return
  }

  await saveApiKey(apiKey)
  sendJson(response, 200, { configured: true })
}

const copyProxyHeaders = (request, apiKey, upstreamPath) => {
  const headers = new Headers()
  for (const [name, value] of Object.entries(request.headers)) {
    if (
      value === undefined ||
      HOP_BY_HOP_HEADERS.has(name) ||
      LOCAL_ONLY_REQUEST_HEADERS.has(name)
    ) {
      continue
    }
    headers.set(name, Array.isArray(value) ? value.join(', ') : value)
  }
  if (upstreamPath.startsWith('/anthropic/v1/')) {
    headers.set('x-api-key', apiKey)
  } else {
    headers.set('Authorization', `Bearer ${apiKey}`)
  }
  return headers
}

const proxyApi = async (request, response, url) => {
  const apiKey = await readApiKey()
  if (!apiKey) {
    sendError(response, 401, 'API Key is not configured', 'api_key_missing')
    return
  }

  const upstreamPath = url.pathname.slice('/api'.length) || '/'
  const target = new URL(`${upstreamPath}${url.search}`, runtime.upstreamOrigin)
  const controller = new AbortController()
  const abort = () => controller.abort()
  request.once('aborted', abort)
  response.once('close', () => {
    if (!response.writableEnded) {
      abort()
    }
  })

  const init = {
    method: request.method,
    headers: copyProxyHeaders(request, apiKey, upstreamPath),
    signal: controller.signal,
  }
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    init.body = Readable.toWeb(request)
    init.duplex = 'half'
  }

  let upstream
  try {
    upstream = await fetch(target, init)
  } catch {
    if (!response.destroyed) {
      sendError(
        response,
        502,
        'Unable to reach DeepSeek API. Check the local server network and try again.',
        'upstream_network'
      )
    }
    return
  }

  const headers = {
    'Cache-Control':
      upstream.headers.get('cache-control') ||
      (upstream.headers.get('content-type')?.includes('text/event-stream') ? 'no-cache' : 'no-store'),
  }
  for (const name of [
    'content-type',
    'x-ds-request-id',
    'x-request-id',
    'anthropic-ratelimit-requests-limit',
    'anthropic-ratelimit-requests-remaining',
  ]) {
    const value = upstream.headers.get(name)
    if (value) {
      headers[name] = value
    }
  }
  response.writeHead(upstream.status, headers)
  response.flushHeaders?.()

  if (!upstream.body) {
    response.end()
    return
  }
  try {
    for await (const chunk of upstream.body) {
      if (response.destroyed) {
        controller.abort()
        return
      }
      if (!response.write(chunk)) {
        await new Promise((resolve) => response.once('drain', resolve))
      }
    }
    response.end()
  } catch {
    controller.abort()
    response.destroy()
  }
}

const resolveStaticFile = async (pathname) => {
  let decoded
  try {
    decoded = decodeURIComponent(pathname)
  } catch {
    return null
  }
  const relative = decoded === '/' ? 'index.html' : decoded.replace(/^\/+/, '')
  const candidate = path.resolve(runtime.distDir, relative)
  if (
    candidate !== runtime.distDir &&
    !candidate.startsWith(`${runtime.distDir}${path.sep}`)
  ) {
    return null
  }
  try {
    await access(candidate)
    return candidate
  } catch {
    return null
  }
}

const serveStatic = async (request, response, url) => {
  const found = await resolveStaticFile(url.pathname)
  const file =
    found || (path.extname(url.pathname) ? null : path.join(runtime.distDir, 'index.html'))
  if (!file) {
    sendError(response, 404, 'Not found', 'not_found')
    return
  }

  try {
    await access(file)
  } catch {
    response.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8' })
    response.end('dist/index.html not found. Run `pnpm build` before starting the server.')
    return
  }

  response.writeHead(200, {
    'Content-Type': MIME_TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream',
    'Cache-Control': file.endsWith('index.html') ? 'no-cache' : 'public, max-age=31536000, immutable',
  })
  if (request.method === 'HEAD') {
    response.end()
    return
  }
  createReadStream(file).pipe(response)
}

const createChatServer = () =>
  http.createServer(async (request, response) => {
    const url = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`)
    try {
      if (url.pathname === runtime.apiKeyPath) {
        await handleApiKey(request, response)
        return
      }
      if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
        await proxyApi(request, response, url)
        return
      }
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        response.setHeader('Allow', 'GET, HEAD')
        sendError(response, 405, 'Method not allowed', 'method_not_allowed')
        return
      }
      await serveStatic(request, response, url)
    } catch (error) {
      // eslint-disable-next-line no-console
      console.error(error instanceof Error ? error.message : String(error))
      if (!response.headersSent) {
        sendError(response, 500, 'Local server error', 'local_server_error')
      } else {
        response.destroy()
      }
    }
  })

export const startServer = async (options = {}) => {
  runtime.distDir = path.resolve(options.distDir || DEFAULT_DIST_DIR)
  runtime.dataDir = path.resolve(options.dataDir || DEFAULT_DATA_DIR)
  runtime.configFile = path.join(runtime.dataDir, 'settings.json')
  runtime.upstreamOrigin = options.upstreamOrigin || DEFAULT_UPSTREAM_ORIGIN
  runtime.apiKeyPath = options.apiKeyPath || DEFAULT_API_KEY_PATH

  const host = options.host || process.env.HOST || '127.0.0.1'
  const port = options.port ?? Number(process.env.PORT || 3000)
  const server = createChatServer()
  await new Promise((resolve, reject) => {
    const onError = (error) => {
      server.off('listening', onListening)
      reject(error)
    }
    const onListening = () => {
      server.off('error', onError)
      resolve()
    }
    server.once('error', onError)
    server.once('listening', onListening)
    server.listen(port, host)
  })
  const address = server.address()
  return {
    server,
    host,
    port: typeof address === 'object' && address ? address.port : port,
  }
}

const isDirectExecution =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)

if (isDirectExecution) {
  startServer()
    .then(({ host, port }) => {
      // eslint-disable-next-line no-console
      console.log(`Chat demo server: http://${host}:${port}`)
    })
    .catch((error) => {
      // eslint-disable-next-line no-console
      console.error(error instanceof Error ? error.message : String(error))
      process.exitCode = 1
    })
}
