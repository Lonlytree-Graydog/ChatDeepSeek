import { createReadStream } from 'node:fs'
import { access, mkdir, readFile, writeFile } from 'node:fs/promises'
import http from 'node:http'
import path from 'node:path'
import { Readable } from 'node:stream'
import { fileURLToPath } from 'node:url'
import { randomUUID } from 'node:crypto'
import { createComfyUIMediaAdapter } from './comfyui-media.js'
import {
  normalizeCapsWriterUrl,
  SpeechServiceError,
  transcribeWithCapsWriter,
} from './caps-writer-speech.js'
import {
  DEFAULT_LM_STUDIO_ADDRESS,
  LmStudioRequestError,
  listLmStudioModels,
  normalizeLmStudioBaseUrl,
  openLmStudioChat,
} from './lm-studio-chat.js'
import {
  DEFAULT_STRATA_ADDRESS,
  listStrataModels,
  normalizeStrataBaseUrl,
  openStrataChat,
} from './strata-chat.js'
import { createLocalLlmServer } from './local-llm-server.js'

const ROOT = path.dirname(fileURLToPath(import.meta.url))
const DEFAULT_DIST_DIR = path.join(ROOT, 'dist')
const DEFAULT_DATA_DIR = path.join(ROOT, '.data')
const DEFAULT_UPSTREAM_ORIGIN = 'https://api.deepseek.com'
const DEFAULT_API_KEY_PATH = '/api/config/key'
const MEDIA_PROVIDERS_PATH = '/api/media/providers'
const MEDIA_GENERATE_PATH = '/api/media/generate'
const SPEECH_CONFIG_PATH = '/api/speech/config'
const SPEECH_TRANSCRIBE_PATH = '/api/speech/transcribe'
const LM_STUDIO_CONFIG_PATH = '/api/chat/lm-studio/config'
const LM_STUDIO_MODELS_PATH = '/api/chat/lm-studio/models'
const LM_STUDIO_CHAT_PATH = '/api/chat/lm-studio/chat'
const STRATA_CONFIG_PATH = '/api/chat/strata/config'
const STRATA_MODELS_PATH = '/api/chat/strata/models'
const STRATA_CHAT_PATH = '/api/chat/strata/chat'
const DEFAULT_CAPS_WRITER_URL = 'ws://127.0.0.1:6016'
const MAX_JSON_BODY = 128 * 1024
const MAX_CHAT_JSON_BODY = 16 * 1024 * 1024
const MAX_LM_STUDIO_IMAGES = 4
const MAX_LM_STUDIO_IMAGE_BYTES = 8 * 1024 * 1024
const MAX_LM_STUDIO_IMAGES_TOTAL_BYTES = 10 * 1024 * 1024
const MAX_SPEECH_BYTES = 8 * 1024 * 1024
const MAX_MEDIA_BYTES = 64 * 1024 * 1024
const MAX_VIDEO_BYTES = 256 * 1024 * 1024
const OPENAI_COMPATIBLE_VOICES = [
  'alloy',
  'ash',
  'ballad',
  'coral',
  'echo',
  'fable',
  'nova',
  'onyx',
  'sage',
  'shimmer',
  'verse',
]

const runtime = {
  distDir: DEFAULT_DIST_DIR,
  dataDir: DEFAULT_DATA_DIR,
  configFile: path.join(DEFAULT_DATA_DIR, 'settings.json'),
  upstreamOrigin: DEFAULT_UPSTREAM_ORIGIN,
  apiKeyPath: DEFAULT_API_KEY_PATH,
  comfyuiMedia: null,
}

const MIME_TYPES = {
  '.css': 'text/css; charset=utf-8',
  '.gif': 'image/gif',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ttf': 'font/ttf',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
}

const STATIC_SECURITY_HEADERS = {
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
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

const readJsonBody = async (request, limit = MAX_JSON_BODY) => {
  const chunks = []
  let size = 0
  for await (const chunk of request) {
    size += chunk.length
    if (size > limit) {
      throw new Error('Request body is too large')
    }
    chunks.push(chunk)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

const readStoredConfig = async () => {
  try {
    const config = JSON.parse(await readFile(runtime.configFile, 'utf8'))
    return config && typeof config === 'object' ? config : {}
  } catch {
    return {}
  }
}

const writeStoredConfig = async (config) => {
  await mkdir(runtime.dataDir, { recursive: true })
  await writeFile(runtime.configFile, `${JSON.stringify(config, null, 2)}\n`, {
    encoding: 'utf8',
    mode: 0o600,
  })
}

const readStoredKey = async () => {
  const config = await readStoredConfig()
  return typeof config.apiKey === 'string' && config.apiKey.trim() ? config.apiKey.trim() : null
}

const readApiKey = async () =>
  (await readStoredKey()) || process.env.DEEPSEEK_API_KEY?.trim() || null

const saveApiKey = async (apiKey) => {
  const config = await readStoredConfig()
  await writeStoredConfig({ ...config, apiKey })
}

const deleteStoredApiKey = async () => {
  const config = await readStoredConfig()
  if (!Object.hasOwn(config, 'apiKey')) {
    return
  }
  delete config.apiKey
  await writeStoredConfig(config)
}

const DEFAULT_LM_STUDIO_CONFIG = {
  baseUrl: DEFAULT_LM_STUDIO_ADDRESS,
  model: '',
  contextWindow: 8192,
  supportsImages: false,
  models: [],
}
const MAX_LM_STUDIO_MODELS = 32

const normalizeLmStudioContextWindow = (value) => {
  const contextWindow = Number(value)
  if (!Number.isSafeInteger(contextWindow) || contextWindow < 1024 || contextWindow > 2_000_000) {
    throw new LmStudioRequestError(
      400,
      'Context window must be a whole number between 1024 and 2000000',
      'invalid_lm_studio_context_window'
    )
  }
  return contextWindow
}

const normalizeLmStudioImageSupport = (value) => {
  if (value === undefined) {
    return false
  }
  if (typeof value !== 'boolean') {
    throw new LmStudioRequestError(
      400,
      'LM Studio image support must be true or false',
      'invalid_lm_studio_image_support'
    )
  }
  return value
}

const normalizeLmStudioModel = (value) => {
  const model = typeof value === 'string' ? value.trim() : ''
  const hasControlCharacter = [...model].some((character) => {
    const code = character.charCodeAt(0)
    return code < 32 || code === 127
  })
  if (!model || model.length > 300 || hasControlCharacter) {
    throw new LmStudioRequestError(400, 'Select a valid LM Studio model', 'invalid_lm_studio_model')
  }
  return model
}

const normalizeLmStudioModelProfiles = (value) => {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_LM_STUDIO_MODELS) {
    throw new LmStudioRequestError(
      400,
      `Configure between 1 and ${MAX_LM_STUDIO_MODELS} LM Studio models`,
      'invalid_lm_studio_models'
    )
  }
  const models = []
  const seen = new Set()
  for (const item of value) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw new LmStudioRequestError(
        400,
        'Each LM Studio model must be configured separately',
        'invalid_lm_studio_models'
      )
    }
    const profile = {
      model: normalizeLmStudioModel(item.model),
      contextWindow: normalizeLmStudioContextWindow(item.contextWindow),
      supportsImages: normalizeLmStudioImageSupport(item.supportsImages),
    }
    if (seen.has(profile.model)) {
      throw new LmStudioRequestError(
        400,
        'Each LM Studio model can be configured only once',
        'duplicate_lm_studio_model'
      )
    }
    seen.add(profile.model)
    models.push(profile)
  }
  return models
}

const normalizeLmStudioMaxTokens = (value) => {
  if (value === undefined) {
    return undefined
  }
  const maxTokens = Number(value)
  if (!Number.isSafeInteger(maxTokens) || maxTokens < 1 || maxTokens > 8192) {
    throw new LmStudioRequestError(
      400,
      'Max tokens must be a whole number between 1 and 8192',
      'invalid_lm_studio_max_tokens'
    )
  }
  return maxTokens
}

const normalizeLmStudioReasoningEffort = (value) => {
  if (value === undefined) {
    return undefined
  }
  if (!['none', 'minimal', 'low', 'medium', 'high'].includes(value)) {
    throw new LmStudioRequestError(
      400,
      'Invalid LM Studio reasoning effort',
      'invalid_lm_studio_reasoning_effort'
    )
  }
  return value
}

const readLmStudioConfig = async () => {
  const config = await readStoredConfig()
  const stored =
    config.lmStudio && typeof config.lmStudio === 'object'
      ? config.lmStudio
      : DEFAULT_LM_STUDIO_CONFIG
  let baseUrl = DEFAULT_LM_STUDIO_CONFIG.baseUrl
  try {
    baseUrl = normalizeLmStudioBaseUrl(stored.baseUrl)
  } catch {
    // 损坏的地址配置回退到默认本机地址。
  }
  const models = []
  const seen = new Set()
  const storedModels = Array.isArray(stored.models) ? stored.models : []
  for (const item of storedModels.slice(0, MAX_LM_STUDIO_MODELS)) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      continue
    }
    try {
      const contextWindow = Number(item.contextWindow)
      const profile = {
        model: normalizeLmStudioModel(item.model),
        contextWindow:
          Number.isSafeInteger(contextWindow) && contextWindow >= 1024 && contextWindow <= 2_000_000
            ? contextWindow
            : DEFAULT_LM_STUDIO_CONFIG.contextWindow,
        supportsImages: item.supportsImages === true,
      }
      if (!seen.has(profile.model)) {
        seen.add(profile.model)
        models.push(profile)
      }
    } catch {
      // 忽略单条损坏的模型配置，其余模型仍可继续使用。
    }
  }
  if (models.length === 0) {
    try {
      const contextWindow = Number(stored.contextWindow)
      const model = normalizeLmStudioModel(stored.model)
      models.push({
        model,
        contextWindow:
          Number.isSafeInteger(contextWindow) && contextWindow >= 1024 && contextWindow <= 2_000_000
            ? contextWindow
            : DEFAULT_LM_STUDIO_CONFIG.contextWindow,
        supportsImages: stored.supportsImages === true,
      })
    } catch {
      // 尚未配置模型或旧配置损坏时保持未配置状态。
    }
  }
  const storedModel =
    typeof stored.model === 'string' && stored.model.trim().length <= 300 ? stored.model.trim() : ''
  const defaultProfile = models.find((profile) => profile.model === storedModel) ??
    models[0] ?? {
      model: DEFAULT_LM_STUDIO_CONFIG.model,
      contextWindow: DEFAULT_LM_STUDIO_CONFIG.contextWindow,
      supportsImages: DEFAULT_LM_STUDIO_CONFIG.supportsImages,
    }
  return {
    baseUrl,
    model: defaultProfile.model,
    contextWindow: defaultProfile.contextWindow,
    supportsImages: defaultProfile.supportsImages,
    models,
  }
}

const publicLmStudioConfig = (config) => ({
  ...config,
  configured: config.models.length > 0,
})

const saveLmStudioConfig = async (config) => {
  const stored = await readStoredConfig()
  await writeStoredConfig({ ...stored, lmStudio: config })
}

const writeLmStudioEvent = (response, event, data) => {
  return response.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
}

const sendLmStudioError = (response, error) => {
  if (error instanceof LmStudioRequestError) {
    sendError(response, error.status, error.message, error.code)
    return
  }
  sendError(
    response,
    502,
    error instanceof Error ? error.message : 'LM Studio request failed',
    'lm_studio_request_failed'
  )
}

const readLmStudioJsonBody = async (request, limit) => {
  if (!request.headers['content-type']?.toLowerCase().startsWith('application/json')) {
    throw new LmStudioRequestError(
      415,
      'LM Studio requests must use application/json',
      'unsupported_lm_studio_content_type'
    )
  }
  try {
    const body = await readJsonBody(request, limit)
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      throw new SyntaxError('JSON object required')
    }
    return body
  } catch (error) {
    if (error instanceof Error && error.message === 'Request body is too large') {
      throw new LmStudioRequestError(
        413,
        'LM Studio request body is too large',
        'lm_studio_request_too_large'
      )
    }
    throw new LmStudioRequestError(400, 'Invalid JSON body', 'invalid_lm_studio_request')
  }
}

const handleLmStudioConfig = async (request, response, url) => {
  if (url.pathname === LM_STUDIO_CONFIG_PATH) {
    if (request.method === 'GET') {
      sendJson(response, 200, publicLmStudioConfig(await readLmStudioConfig()))
      return
    }
    if (request.method === 'POST') {
      let body
      try {
        body = await readLmStudioJsonBody(request, MAX_JSON_BODY)
        const baseUrl = normalizeLmStudioBaseUrl(body.baseUrl)
        const models =
          body.models === undefined
            ? [
                {
                  model: normalizeLmStudioModel(body.model),
                  contextWindow: normalizeLmStudioContextWindow(body.contextWindow),
                  supportsImages: normalizeLmStudioImageSupport(body.supportsImages),
                },
              ]
            : normalizeLmStudioModelProfiles(body.models)
        const requestedDefault =
          body.models === undefined ? models[0].model : normalizeLmStudioModel(body.model)
        const defaultProfile = models.find((profile) => profile.model === requestedDefault) ?? null
        if (!defaultProfile) {
          throw new LmStudioRequestError(
            400,
            'The default LM Studio model must be included in the configured models',
            'invalid_lm_studio_default_model'
          )
        }
        const config = {
          baseUrl,
          model: defaultProfile.model,
          contextWindow: defaultProfile.contextWindow,
          supportsImages: defaultProfile.supportsImages,
          models,
        }
        await saveLmStudioConfig(config)
        sendJson(response, 200, publicLmStudioConfig(config))
      } catch (error) {
        sendLmStudioError(response, error)
      }
      return
    }
    response.setHeader('Allow', 'GET, POST')
    sendError(response, 405, 'Method not allowed', 'method_not_allowed')
    return
  }

  if (request.method !== 'POST') {
    response.setHeader('Allow', 'POST')
    sendError(response, 405, 'Method not allowed', 'method_not_allowed')
    return
  }
  const controller = new AbortController()
  try {
    const body = await readLmStudioJsonBody(request, MAX_JSON_BODY)
    const baseUrl =
      typeof body.baseUrl === 'string' && body.baseUrl.trim()
        ? body.baseUrl
        : (await readLmStudioConfig()).baseUrl
    const modelList = await listLmStudioModels(baseUrl, controller.signal)
    sendJson(response, 200, modelList)
  } catch (error) {
    sendLmStudioError(response, error)
  }
}

const parseLmStudioImage = (value, totals) => {
  if (
    !value ||
    typeof value !== 'object' ||
    typeof value.name !== 'string' ||
    !value.name.trim() ||
    value.name.length > 300 ||
    (value.mimeType !== 'image/png' && value.mimeType !== 'image/jpeg') ||
    typeof value.dataBase64 !== 'string' ||
    !value.dataBase64 ||
    value.dataBase64.length % 4 !== 0 ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(value.dataBase64)
  ) {
    throw new LmStudioRequestError(
      400,
      'LM Studio images must be valid PNG or JPEG data',
      'invalid_lm_studio_image'
    )
  }
  const bytes = Buffer.from(value.dataBase64, 'base64')
  const png = bytes
    .subarray(0, 8)
    .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  const jpeg = bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
  if (
    !bytes.length ||
    (value.mimeType === 'image/png' && !png) ||
    (value.mimeType === 'image/jpeg' && !jpeg)
  ) {
    throw new LmStudioRequestError(
      400,
      'LM Studio image data does not match its declared format',
      'invalid_lm_studio_image'
    )
  }
  if (bytes.length > MAX_LM_STUDIO_IMAGE_BYTES) {
    throw new LmStudioRequestError(
      413,
      'Each LM Studio image must be 8 MB or smaller',
      'lm_studio_image_too_large'
    )
  }
  totals.count += 1
  totals.bytes += bytes.length
  if (totals.count > MAX_LM_STUDIO_IMAGES) {
    throw new LmStudioRequestError(
      400,
      'LM Studio accepts at most 4 images per request',
      'lm_studio_too_many_images'
    )
  }
  if (totals.bytes > MAX_LM_STUDIO_IMAGES_TOTAL_BYTES) {
    throw new LmStudioRequestError(
      413,
      'LM Studio images must total 10 MB or less',
      'lm_studio_images_too_large'
    )
  }
  return {
    name: value.name.trim(),
    mimeType: value.mimeType,
    dataBase64: bytes.toString('base64'),
  }
}

const parseLmStudioMessages = (value) => {
  if (!Array.isArray(value) || value.length === 0 || value.length > 2000) {
    throw new LmStudioRequestError(
      400,
      'LM Studio chat requires at least one message',
      'invalid_lm_studio_messages'
    )
  }
  let characters = 0
  const imageTotals = { count: 0, bytes: 0 }
  const messages = value.map((message) => {
    if (
      !message ||
      typeof message !== 'object' ||
      !['system', 'user', 'assistant'].includes(message.role) ||
      typeof message.content !== 'string' ||
      (message.images !== undefined && !Array.isArray(message.images)) ||
      (message.images?.length > 0 && message.role !== 'user')
    ) {
      throw new LmStudioRequestError(
        400,
        'LM Studio chat contains an invalid message',
        'invalid_lm_studio_messages'
      )
    }
    characters += message.content.length
    if (characters > MAX_CHAT_JSON_BODY) {
      throw new LmStudioRequestError(
        413,
        'LM Studio chat context is too large',
        'lm_studio_context_too_large'
      )
    }
    const images = Array.isArray(message.images)
      ? message.images.map((image) => parseLmStudioImage(image, imageTotals))
      : []
    return {
      role: message.role,
      content: message.content,
      ...(images.length > 0 ? { images } : {}),
    }
  })
  if (
    !messages.some(
      (message) =>
        message.role === 'user' &&
        (message.content.trim() || (message.images && message.images.length > 0))
    )
  ) {
    throw new LmStudioRequestError(
      400,
      'LM Studio chat requires a user message',
      'invalid_lm_studio_messages'
    )
  }
  return messages
}

const handleLmStudioChat = async (request, response) => {
  if (request.method !== 'POST') {
    response.setHeader('Allow', 'POST')
    sendError(response, 405, 'Method not allowed', 'method_not_allowed')
    return
  }
  let body
  let stream
  const controller = new AbortController()
  const abort = () => controller.abort()
  request.once('aborted', abort)
  response.once('close', () => {
    if (!response.writableEnded) {
      abort()
    }
  })
  try {
    body = await readLmStudioJsonBody(request, MAX_CHAT_JSON_BODY)
    const config = await readLmStudioConfig()
    if (config.models.length === 0) {
      throw new LmStudioRequestError(
        400,
        'Configure LM Studio before starting a local chat',
        'lm_studio_not_configured'
      )
    }
    const requestedModel = normalizeLmStudioModel(body.model)
    const modelProfile = config.models.find((profile) => profile.model === requestedModel)
    if (!modelProfile) {
      throw new LmStudioRequestError(
        400,
        'Select a configured LM Studio model',
        'lm_studio_model_not_configured'
      )
    }
    const messages = parseLmStudioMessages(body.messages)
    if (!modelProfile.supportsImages && messages.some((message) => message.images?.length)) {
      throw new LmStudioRequestError(
        400,
        'Image input is not enabled for the selected LM Studio model',
        'lm_studio_images_not_enabled'
      )
    }
    stream = await openLmStudioChat({
      baseUrl: config.baseUrl,
      model: requestedModel,
      messages,
      maxTokens: normalizeLmStudioMaxTokens(body.maxTokens),
      reasoningEffort: normalizeLmStudioReasoningEffort(body.reasoningEffort),
      signal: controller.signal,
    })
  } catch (error) {
    if (!response.destroyed) {
      sendLmStudioError(response, error)
    }
    return
  }
  response.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
  })
  response.flushHeaders?.()
  try {
    for await (const event of stream) {
      if (!writeLmStudioEvent(response, event.type, event) && !response.destroyed) {
        await new Promise((resolve) => response.once('drain', resolve))
      }
    }
  } catch (error) {
    if (!controller.signal.aborted && !response.destroyed) {
      writeLmStudioEvent(response, 'error', {
        type: 'error',
        code: error instanceof LmStudioRequestError ? error.code : 'lm_studio_stream_failed',
        message: error instanceof Error ? error.message : 'LM Studio stream failed',
      })
    }
  } finally {
    if (!response.destroyed) {
      response.end()
    }
  }
}

const strataServer = createLocalLlmServer(
  {
    storageKey: 'strata',
    label: 'Strata',
    codePrefix: 'strata',
    defaultConfig: {
      baseUrl: DEFAULT_STRATA_ADDRESS,
      contextWindow: 8192,
    },
    normalizeBaseUrl: normalizeStrataBaseUrl,
    listModels: (baseUrl, apiKey, signal) => listStrataModels(baseUrl, apiKey, signal),
    openChat: (options) => openStrataChat(options),
    supportsApiKey: true,
  },
  {
    readJsonBody,
    readStoredConfig,
    sendError,
    sendJson,
    writeStoredConfig,
  }
)

const normalizeSpeechCloudBaseUrl = (value) => {
  if (!value) {
    return ''
  }
  let url
  try {
    url = new URL(value)
  } catch {
    throw new SpeechServiceError(
      'invalid_speech_service_url',
      'Enter a valid cloud speech API URL',
      400
    )
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new SpeechServiceError(
      'invalid_speech_service_url',
      'Cloud speech API URL must use HTTP or HTTPS',
      400
    )
  }
  if (url.username || url.password) {
    throw new SpeechServiceError(
      'invalid_speech_service_url',
      'Put credentials in the API Key field instead of the URL',
      400
    )
  }
  url.search = ''
  url.hash = ''
  return url.toString().replace(/\/+$/, '')
}

const speechRecognitionSettings = (config) => {
  const stored = config.speechRecognition
  let capsWriterUrl = DEFAULT_CAPS_WRITER_URL
  try {
    capsWriterUrl = normalizeCapsWriterUrl(
      typeof stored?.capsWriterUrl === 'string' ? stored.capsWriterUrl : DEFAULT_CAPS_WRITER_URL
    )
  } catch {
    // A damaged or obsolete value must not disable the built-in provider.
  }
  let openAICompatibleBaseUrl = ''
  try {
    openAICompatibleBaseUrl = normalizeSpeechCloudBaseUrl(
      typeof stored?.openAICompatible?.baseUrl === 'string' ? stored.openAICompatible.baseUrl : ''
    )
  } catch {
    // Keep an unreadable saved endpoint from breaking the other providers.
  }
  return {
    provider:
      stored?.provider === 'capsWriter'
        ? 'capsWriter'
        : stored?.provider === 'openAICompatible'
          ? 'openAICompatible'
          : 'deepseek',
    capsWriterUrl,
    openAICompatible: {
      baseUrl: openAICompatibleBaseUrl,
      model:
        typeof stored?.openAICompatible?.model === 'string'
          ? stored.openAICompatible.model.trim()
          : '',
      apiKey:
        typeof stored?.openAICompatible?.apiKey === 'string'
          ? stored.openAICompatible.apiKey.trim()
          : '',
    },
  }
}

const publicSpeechRecognitionConfig = (settings) => ({
  provider: settings.provider,
  capsWriterUrl: settings.capsWriterUrl,
  openAICompatibleBaseUrl: settings.openAICompatible.baseUrl,
  openAICompatibleModel: settings.openAICompatible.model,
  openAICompatibleApiKeyConfigured: Boolean(settings.openAICompatible.apiKey),
})

const readSpeechRecognitionSettings = async () =>
  speechRecognitionSettings(await readStoredConfig())

const handleSpeechRecognitionConfig = async (request, response) => {
  if (request.method === 'GET') {
    sendJson(response, 200, publicSpeechRecognitionConfig(await readSpeechRecognitionSettings()))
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

  try {
    const body = await readJsonBody(request)
    if (
      body.provider !== 'deepseek' &&
      body.provider !== 'openAICompatible' &&
      body.provider !== 'capsWriter'
    ) {
      throw new SpeechServiceError(
        'invalid_speech_provider',
        'Choose DeepSeek, an OpenAI-compatible API, or CapsWriter',
        400
      )
    }
    const config = await readStoredConfig()
    const existing = speechRecognitionSettings(config)
    const openAICompatibleBaseUrl = normalizeSpeechCloudBaseUrl(
      typeof body.openAICompatibleBaseUrl === 'string' ? body.openAICompatibleBaseUrl.trim() : ''
    )
    const openAICompatibleModel =
      typeof body.openAICompatibleModel === 'string' ? body.openAICompatibleModel.trim() : ''
    const openAICompatibleApiKey =
      typeof body.openAICompatibleApiKey === 'string' && body.openAICompatibleApiKey.trim()
        ? body.openAICompatibleApiKey.trim()
        : existing.openAICompatible.apiKey
    if (
      body.provider === 'openAICompatible' &&
      (!openAICompatibleBaseUrl || !openAICompatibleModel || !openAICompatibleApiKey)
    ) {
      throw new SpeechServiceError(
        'invalid_speech_provider_settings',
        'OpenAI-compatible speech API URL, model, and API Key are required',
        400
      )
    }
    const next = {
      provider: body.provider,
      capsWriterUrl: normalizeCapsWriterUrl(body.capsWriterUrl),
      openAICompatible: {
        baseUrl: openAICompatibleBaseUrl,
        model: openAICompatibleModel,
        apiKey: openAICompatibleApiKey,
      },
    }
    await writeStoredConfig({ ...config, speechRecognition: next })
    sendJson(response, 200, publicSpeechRecognitionConfig(next))
  } catch (error) {
    if (error instanceof SpeechServiceError) {
      sendError(response, error.status, error.message, error.code)
      return
    }
    sendError(response, 400, 'Invalid speech recognition settings', 'invalid_request')
  }
}

const transcribeWithDeepSeek = async (audio, signal) => {
  const apiKey = await readApiKey()
  if (!apiKey) {
    throw new SpeechServiceError('api_key_missing', 'DeepSeek API Key is not configured', 401)
  }
  const form = new FormData()
  form.append('file', new Blob([audio], { type: 'audio/wav' }), 'recording.wav')
  let upstream
  try {
    upstream = await fetch(new URL('/v1/tools/asr', runtime.upstreamOrigin), {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}` },
      body: form,
      signal,
    })
  } catch {
    if (signal.aborted) {
      throw signal.reason
    }
    throw new SpeechServiceError(
      'speech_service_unavailable',
      'Unable to reach DeepSeek speech recognition',
      502
    )
  }
  const raw = await upstream.text()
  if (!upstream.ok) {
    throw new SpeechServiceError(
      'speech_cloud_failed',
      'DeepSeek speech recognition failed',
      upstream.status
    )
  }
  try {
    const body = JSON.parse(raw)
    if (typeof body?.text !== 'string') {
      throw new Error('Missing transcript')
    }
    return body.text
  } catch {
    throw new SpeechServiceError(
      'speech_protocol_error',
      'DeepSeek returned an incompatible recognition response'
    )
  }
}

const transcribeWithOpenAICompatible = async (audio, settings, signal) => {
  const { baseUrl, model, apiKey } = settings.openAICompatible
  if (!baseUrl || !model || !apiKey) {
    throw new SpeechServiceError(
      'invalid_speech_provider_settings',
      'OpenAI-compatible speech API is not fully configured',
      400
    )
  }
  const form = new FormData()
  form.append('file', new Blob([audio], { type: 'audio/wav' }), 'recording.wav')
  form.append('model', model)
  let upstream
  try {
    upstream = await fetch(`${baseUrl}/audio/transcriptions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}` },
      body: form,
      signal,
    })
  } catch {
    if (signal.aborted) {
      throw signal.reason
    }
    throw new SpeechServiceError(
      'speech_service_unavailable',
      'Unable to reach the OpenAI-compatible speech API',
      502
    )
  }
  const raw = await upstream.text()
  if (!upstream.ok) {
    throw new SpeechServiceError(
      'speech_cloud_failed',
      'OpenAI-compatible speech recognition failed',
      upstream.status
    )
  }
  try {
    const result = JSON.parse(raw)
    if (typeof result?.text !== 'string') {
      throw new Error('Missing transcript')
    }
    return result.text
  } catch {
    throw new SpeechServiceError(
      'speech_protocol_error',
      'The speech API returned an incompatible recognition response'
    )
  }
}

const handleSpeechTranscribe = async (request, response) => {
  if (request.method !== 'POST') {
    response.setHeader('Allow', 'POST')
    sendError(response, 405, 'Method not allowed', 'method_not_allowed')
    return
  }
  if (!request.headers['content-type']?.toLowerCase().includes('audio/wav')) {
    sendError(response, 415, 'Expected an audio/wav recording', 'unsupported_media_type')
    return
  }

  const controller = new AbortController()
  let audio
  try {
    audio = await readLimitedBody(request, MAX_SPEECH_BYTES)
  } catch {
    if (request.destroyed || response.destroyed) {
      return
    }
    sendError(response, 413, 'The recording is too large', 'speech_too_large')
    return
  }
  if (audio.length === 0) {
    sendError(response, 400, 'The recording is empty', 'speech_invalid_audio')
    return
  }

  const abort = () => controller.abort()
  request.once('aborted', abort)
  response.once('close', () => {
    if (!response.writableEnded) {
      abort()
    }
  })

  try {
    const settings = await readSpeechRecognitionSettings()
    const text =
      settings.provider === 'capsWriter'
        ? await transcribeWithCapsWriter(audio, {
            url: settings.capsWriterUrl,
            signal: controller.signal,
          })
        : settings.provider === 'openAICompatible'
          ? await transcribeWithOpenAICompatible(audio, settings, controller.signal)
          : await transcribeWithDeepSeek(audio, controller.signal)
    sendJson(response, 200, { text })
  } catch (error) {
    if (controller.signal.aborted || response.destroyed) {
      return
    }
    if (error instanceof SpeechServiceError) {
      sendError(response, error.status, error.message, error.code)
      return
    }
    sendError(response, 502, 'Speech recognition failed', 'speech_failed')
  }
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
  if (request.method === 'DELETE') {
    await deleteStoredApiKey()
    sendJson(response, 200, {
      configured: Boolean(await readApiKey()),
    })
    return
  }
  if (request.method !== 'POST') {
    response.setHeader('Allow', 'GET, POST, DELETE')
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

const normalizeProviderUrl = (value) => {
  const url = new URL(value)
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('Provider URL must use HTTP or HTTPS')
  }
  url.search = ''
  url.hash = ''
  return url.toString().replace(/\/+$/, '')
}

const normalizeVideoDuration = (value, fallback = '4') => {
  const duration = Number(value)
  return Number.isFinite(duration) && duration >= 1 && duration <= 60
    ? String(Math.round(duration))
    : fallback
}

const mediaProviderDefaults = (provider) => {
  const isBigModel = new URL(provider.baseUrl).hostname.endsWith('bigmodel.cn')
  const voices =
    Array.isArray(provider.voices) && provider.voices.length > 0
      ? provider.voices
      : isBigModel
        ? ['female']
        : OPENAI_COMPATIBLE_VOICES
  const requestedVoice =
    typeof provider.defaultVoice === 'string' && provider.defaultVoice.trim()
      ? provider.defaultVoice.trim()
      : ''
  return {
    imageSize:
      typeof provider.imageSize === 'string' && provider.imageSize.trim()
        ? provider.imageSize.trim()
        : '1024x1024',
    audioFormat: ['mp3', 'wav', 'pcm'].includes(provider.audioFormat)
      ? provider.audioFormat
      : isBigModel
        ? 'wav'
        : 'mp3',
    videoSize:
      typeof provider.videoSize === 'string' && provider.videoSize.trim()
        ? provider.videoSize.trim()
        : '1280x720',
    videoDuration: normalizeVideoDuration(provider.videoDuration),
    videoFormat: provider.videoFormat === 'webm' ? 'webm' : 'mp4',
    voices,
    defaultVoice: voices.includes(requestedVoice) ? requestedVoice : voices[0],
  }
}

const publicMediaProvider = (provider) => ({
  id: provider.id,
  name: provider.name,
  kind: provider.kind,
  baseUrl: provider.baseUrl,
  models: provider.models,
  ...mediaProviderDefaults(provider),
  configured: Boolean(provider.apiKey),
})

const readMediaProviders = async () => {
  const config = await readStoredConfig()
  return Array.isArray(config.mediaProviders)
    ? config.mediaProviders.filter((provider) => provider && typeof provider.id === 'string')
    : []
}

const saveMediaProviders = async (providers) => {
  const config = await readStoredConfig()
  await writeStoredConfig({ ...config, mediaProviders: providers })
}

const parseProviderBody = (body, existing) => {
  const name = typeof body.name === 'string' ? body.name.trim() : ''
  const kind =
    body.kind === 'image' || body.kind === 'audio' || body.kind === 'video' ? body.kind : ''
  const baseUrl = typeof body.baseUrl === 'string' ? normalizeProviderUrl(body.baseUrl.trim()) : ''
  const models = [
    ...new Set(
      (Array.isArray(body.models) ? body.models : [])
        .flatMap((model) => (typeof model === 'string' ? model.split(',') : []))
        .map((model) => model.trim())
        .filter(Boolean)
    ),
  ]
  const apiKey =
    typeof body.apiKey === 'string' && body.apiKey.trim()
      ? body.apiKey.trim()
      : existing?.apiKey || ''
  if (!name || !kind || !baseUrl || models.length === 0 || !apiKey) {
    throw new Error('Provider name, type, URL, model, and API Key are required')
  }
  const inferred = mediaProviderDefaults({ baseUrl })
  const voices = [
    ...new Set(
      (Array.isArray(body.voices) ? body.voices : [])
        .flatMap((voice) => (typeof voice === 'string' ? voice.split(',') : []))
        .map((voice) => voice.trim())
        .filter(Boolean)
    ),
  ]
  const selectedVoices = voices.length > 0 ? voices : existing?.voices || inferred.voices
  const requestedVoice =
    typeof body.defaultVoice === 'string' && body.defaultVoice.trim()
      ? body.defaultVoice.trim()
      : existing?.defaultVoice || inferred.defaultVoice
  const defaultVoice = selectedVoices.includes(requestedVoice) ? requestedVoice : selectedVoices[0]
  return {
    id: existing?.id || `media-${randomUUID()}`,
    name,
    kind,
    baseUrl,
    models,
    imageSize:
      typeof body.imageSize === 'string' && body.imageSize.trim()
        ? body.imageSize.trim()
        : existing?.imageSize || '1024x1024',
    audioFormat:
      body.audioFormat === 'mp3' || body.audioFormat === 'wav' || body.audioFormat === 'pcm'
        ? body.audioFormat
        : existing?.audioFormat || mediaProviderDefaults({ baseUrl }).audioFormat,
    videoSize:
      typeof body.videoSize === 'string' && body.videoSize.trim()
        ? body.videoSize.trim()
        : existing?.videoSize || '1280x720',
    videoDuration: normalizeVideoDuration(
      body.videoDuration,
      normalizeVideoDuration(existing?.videoDuration)
    ),
    videoFormat:
      body.videoFormat === 'webm'
        ? 'webm'
        : body.videoFormat === 'mp4'
          ? 'mp4'
          : existing?.videoFormat || 'mp4',
    voices: selectedVoices,
    defaultVoice,
    apiKey,
  }
}

const handleMediaProviders = async (request, response, url) => {
  const providers = await readMediaProviders()
  if (request.method === 'GET' && url.pathname === MEDIA_PROVIDERS_PATH) {
    sendJson(response, 200, {
      providers: providers.map(publicMediaProvider),
    })
    return
  }
  if (request.method === 'POST' && url.pathname === MEDIA_PROVIDERS_PATH) {
    let body
    try {
      body = await readJsonBody(request)
    } catch {
      sendError(response, 400, 'Invalid JSON body', 'invalid_request')
      return
    }
    const requestedId = typeof body.id === 'string' ? body.id : ''
    const existing = requestedId ? providers.find((provider) => provider.id === requestedId) : null
    if (requestedId && !existing) {
      sendError(response, 404, 'Provider not found', 'provider_not_found')
      return
    }
    try {
      const provider = parseProviderBody(body, existing)
      const next = existing
        ? providers.map((item) => (item.id === provider.id ? provider : item))
        : [...providers, provider]
      await saveMediaProviders(next)
      sendJson(response, 200, { provider: publicMediaProvider(provider) })
    } catch (error) {
      sendError(
        response,
        400,
        error instanceof Error ? error.message : 'Invalid provider configuration',
        'invalid_provider'
      )
    }
    return
  }
  if (request.method === 'DELETE' && url.pathname.startsWith(`${MEDIA_PROVIDERS_PATH}/`)) {
    const providerId = decodeURIComponent(url.pathname.slice(MEDIA_PROVIDERS_PATH.length + 1))
    const next = providers.filter((provider) => provider.id !== providerId)
    if (next.length === providers.length) {
      sendError(response, 404, 'Provider not found', 'provider_not_found')
      return
    }
    await saveMediaProviders(next)
    sendJson(response, 200, { deleted: true })
    return
  }
  response.setHeader('Allow', 'GET, POST, DELETE')
  sendError(response, 405, 'Method not allowed', 'method_not_allowed')
}

const readLimitedBody = async (stream, limit = MAX_MEDIA_BYTES) => {
  const chunks = []
  let size = 0
  for await (const chunk of stream) {
    size += chunk.length
    if (size > limit) {
      throw new Error('Media response is too large')
    }
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}

const mediaErrorMessage = async (upstream) => {
  const text = await upstream.text().catch(() => '')
  try {
    const body = JSON.parse(text)
    if (typeof body?.error?.message === 'string') {
      return body.error.message
    }
    if (typeof body?.message === 'string') {
      return body.message
    }
  } catch {
    // Preserve the provider text below.
  }
  return text || upstream.statusText || 'Media provider request failed'
}

const imageMime = (bytes, contentType = '') => {
  if (bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return 'image/png'
  }
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    return 'image/jpeg'
  }
  if (
    bytes.subarray(0, 6).toString() === 'GIF87a' ||
    bytes.subarray(0, 6).toString() === 'GIF89a'
  ) {
    return 'image/gif'
  }
  if (bytes.subarray(0, 4).toString() === 'RIFF' && bytes.subarray(8, 12).toString() === 'WEBP') {
    return 'image/webp'
  }
  return contentType.startsWith('image/') ? contentType.split(';')[0] : 'application/octet-stream'
}

const videoMime = (bytes, contentType = '') => {
  if (bytes.subarray(4, 8).toString() === 'ftyp') {
    return 'video/mp4'
  }
  if (bytes.subarray(0, 4).toString('hex') === '1a45dfa3') {
    return 'video/webm'
  }
  if (bytes.subarray(0, 4).toString() === 'OggS') {
    return 'video/ogg'
  }
  return contentType.startsWith('video/') ? contentType.split(';')[0] : 'video/mp4'
}

class MediaProviderRequestError extends Error {
  constructor(status, message, code = 'media_provider_error') {
    super(message)
    this.status = status
    this.code = code
  }
}

const wait = (delay, signal) =>
  new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(signal.reason)
      return
    }
    let timer
    const abort = () => {
      clearTimeout(timer)
      reject(signal.reason)
    }
    const complete = () => {
      signal.removeEventListener('abort', abort)
      resolve()
    }
    timer = setTimeout(complete, delay)
    signal.addEventListener('abort', abort, { once: true })
  })

const videoJobError = (payload) => {
  const message =
    typeof payload?.error?.message === 'string'
      ? payload.error.message
      : typeof payload?.message === 'string'
        ? payload.message
        : ''
  throw new MediaProviderRequestError(502, message || 'Video generation failed')
}

const fetchVideoAsset = async (value, provider, signal, accept) => {
  const assetUrl = new URL(value, `${provider.baseUrl}/`)
  const sameOrigin = assetUrl.origin === new URL(provider.baseUrl).origin
  const assetResponse = await fetch(assetUrl, {
    headers: {
      Accept: accept,
      ...(sameOrigin ? { Authorization: `Bearer ${provider.apiKey}` } : {}),
    },
    signal,
  })
  if (!assetResponse.ok) {
    throw new MediaProviderRequestError(
      assetResponse.status,
      await mediaErrorMessage(assetResponse)
    )
  }
  const bytes = await readLimitedBody(assetResponse.body, MAX_VIDEO_BYTES)
  return {
    bytes,
    contentType: videoMime(bytes, assetResponse.headers.get('content-type') || ''),
  }
}

const isZhipuVideoProvider = (provider, model) => {
  if (/^cogvideo/i.test(model)) {
    return true
  }
  const hostname = new URL(provider.baseUrl).hostname
  return hostname === 'bigmodel.cn' || hostname.endsWith('.bigmodel.cn')
}

const zhipuVideoResultUrl = (payload) => {
  const value = payload?.video_result?.[0]?.url
  return typeof value === 'string' && value.trim() ? value.trim() : ''
}

const generateZhipuVideoMedia = async ({ provider, model, prompt, size, signal }) => {
  const headers = {
    Authorization: `Bearer ${provider.apiKey}`,
    'Content-Type': 'application/json',
  }
  const createResponse = await fetch(mediaEndpoint(provider.baseUrl, 'videos/generations'), {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model,
      prompt,
      size: typeof size === 'string' && size.trim() ? size.trim() : provider.videoSize,
      duration: Number(provider.videoDuration) || 4,
    }),
    signal,
  })
  if (!createResponse.ok) {
    throw new MediaProviderRequestError(
      createResponse.status,
      await mediaErrorMessage(createResponse)
    )
  }
  let payload = await createResponse.json()
  const videoId = typeof payload?.id === 'string' ? payload.id.trim() : ''
  if (!videoId) {
    throw new MediaProviderRequestError(
      502,
      'Zhipu video provider returned no task ID',
      'invalid_media_response'
    )
  }

  for (;;) {
    const status = String(payload?.task_status ?? '').toUpperCase()
    if (status === 'SUCCESS') {
      const url = zhipuVideoResultUrl(payload)
      if (!url) {
        throw new MediaProviderRequestError(
          502,
          'Zhipu video task completed without a video URL',
          'invalid_media_response'
        )
      }
      return fetchVideoAsset(url, provider, signal, 'video/mp4')
    }
    if (status === 'FAIL' || status === 'FAILED') {
      videoJobError(payload)
    }
    await wait(1_500, signal)
    const statusResponse = await fetch(
      mediaEndpoint(provider.baseUrl, `async-result/${encodeURIComponent(videoId)}`),
      { headers: { Authorization: `Bearer ${provider.apiKey}` }, signal }
    )
    if (!statusResponse.ok) {
      throw new MediaProviderRequestError(
        statusResponse.status,
        await mediaErrorMessage(statusResponse)
      )
    }
    payload = await statusResponse.json()
  }
}

const isMiniMaxH3VideoModel = (model) => /^minimax-h3(?:-|$)/i.test(model)

const isMiniMaxVideoProvider = (provider, model) => {
  if (isMiniMaxH3VideoModel(model)) {
    return false
  }
  const hostname = new URL(provider.baseUrl).hostname
  return hostname === 'minimaxi.com' || hostname.endsWith('.minimaxi.com')
}

const minimaxVideoResolution = (value) => {
  const match = /^(\d+)x(\d+)$/i.exec(value)
  if (!match) {
    return '768P'
  }
  const shorterSide = Math.min(Number(match[1]), Number(match[2]))
  return shorterSide >= 1080 ? '1080P' : '768P'
}

const minimaxVideoDuration = (value) => (Number(value) > 8 ? 10 : 6)

const minimaxVideoDimensions = (value) => {
  const match = /^(\d+)x(\d+)$/i.exec(value)
  if (!match) {
    return null
  }
  const width = Number(match[1])
  const height = Number(match[2])
  return width > 0 && height > 0 ? { width, height } : null
}

const minimaxH3VideoResolution = (model, value) => {
  const dimensions = minimaxVideoDimensions(value)
  const shorterSide = dimensions ? Math.min(dimensions.width, dimensions.height) : 0
  if (/^minimax-h3$/i.test(model)) {
    return shorterSide >= 1440 ? '2K' : '768P'
  }
  return shorterSide > 0 && shorterSide <= 540 ? '480P' : '768P'
}

const minimaxH3VideoDuration = (model, value) => {
  const minimum = /^minimax-h3-max$/i.test(model) ? 5 : 4
  const duration = Number(value)
  return Number.isFinite(duration) ? Math.min(15, Math.max(minimum, Math.round(duration))) : minimum
}

const minimaxH3VideoRatio = (value) => {
  const dimensions = minimaxVideoDimensions(value)
  if (!dimensions) {
    return '16:9'
  }
  const requested = dimensions.width / dimensions.height
  const ratios = [
    ['16:9', 16 / 9],
    ['9:16', 9 / 16],
    ['4:3', 4 / 3],
    ['3:4', 3 / 4],
    ['1:1', 1],
    ['21:9', 21 / 9],
  ]
  return ratios.reduce((nearest, [label, ratio]) =>
    Math.abs(Math.log(requested / ratio)) < Math.abs(Math.log(requested / nearest[1]))
      ? [label, ratio]
      : nearest
  )[0]
}

const parseMiniMaxPayload = async (response) => {
  if (!response.ok) {
    throw new MediaProviderRequestError(response.status, await mediaErrorMessage(response))
  }
  const payload = await response.json()
  const base = payload?.base_resp
  if (base && Number(base.status_code) !== 0) {
    throw new MediaProviderRequestError(
      502,
      base.status_msg || `MiniMax error ${base.status_code}`,
      'media_provider_error'
    )
  }
  return payload
}

const generateMiniMaxH3VideoMedia = async ({ provider, model, prompt, size, signal }) => {
  const headers = { Authorization: `Bearer ${provider.apiKey}` }
  const requestedSize = typeof size === 'string' && size.trim() ? size.trim() : provider.videoSize
  const createPayload = await parseMiniMaxPayload(
    await fetch(mediaEndpoint(provider.baseUrl, 'video_generation'), {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        content: [{ type: 'text', text: prompt }],
        duration: minimaxH3VideoDuration(model, provider.videoDuration),
        resolution: minimaxH3VideoResolution(model, requestedSize),
        ratio: minimaxH3VideoRatio(requestedSize),
      }),
      signal,
    })
  )
  const taskId = typeof createPayload?.task_id === 'string' ? createPayload.task_id.trim() : ''
  if (!taskId) {
    throw new MediaProviderRequestError(
      502,
      'MiniMax H3 video provider returned no task ID',
      'invalid_media_response'
    )
  }

  for (;;) {
    const statusPayload = await parseMiniMaxPayload(
      await fetch(
        mediaEndpoint(provider.baseUrl, `query/video_generation/${encodeURIComponent(taskId)}`),
        { headers, signal }
      )
    )
    const task =
      statusPayload?.task && typeof statusPayload.task === 'object'
        ? statusPayload.task
        : statusPayload
    const status = String(task?.status ?? '').toLowerCase()
    if (status === 'success' || status === 'succeeded' || status === 'completed') {
      const downloadUrl = task?.content?.url
      if (typeof downloadUrl !== 'string' || !downloadUrl.trim()) {
        throw new MediaProviderRequestError(
          502,
          'MiniMax H3 video task completed without a video URL',
          'invalid_media_response'
        )
      }
      return fetchVideoAsset(downloadUrl, provider, signal, 'video/mp4')
    }
    if (status === 'fail' || status === 'failed' || status === 'cancelled') {
      const message =
        typeof task?.error?.message === 'string' && task.error.message.trim()
          ? task.error.message
          : 'MiniMax H3 video generation failed'
      throw new MediaProviderRequestError(502, message)
    }
    await wait(2_000, signal)
  }
}

const generateMiniMaxLegacyVideoMedia = async ({ provider, model, prompt, size, signal }) => {
  const headers = { Authorization: `Bearer ${provider.apiKey}` }
  const requestedSize = typeof size === 'string' && size.trim() ? size.trim() : provider.videoSize
  const createPayload = await parseMiniMaxPayload(
    await fetch(mediaEndpoint(provider.baseUrl, 'video_generation'), {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        prompt,
        duration: minimaxVideoDuration(provider.videoDuration),
        resolution: minimaxVideoResolution(requestedSize),
      }),
      signal,
    })
  )
  const taskId = typeof createPayload?.task_id === 'string' ? createPayload.task_id.trim() : ''
  if (!taskId) {
    throw new MediaProviderRequestError(
      502,
      'MiniMax video provider returned no task ID',
      'invalid_media_response'
    )
  }

  let fileId = ''
  for (;;) {
    const statusPayload = await parseMiniMaxPayload(
      await fetch(
        mediaEndpoint(
          provider.baseUrl,
          `query/video_generation?task_id=${encodeURIComponent(taskId)}`
        ),
        { headers, signal }
      )
    )
    const status = String(statusPayload?.status ?? '').toLowerCase()
    if (status === 'success') {
      fileId = typeof statusPayload.file_id === 'string' ? statusPayload.file_id.trim() : ''
      if (!fileId) {
        throw new MediaProviderRequestError(
          502,
          'MiniMax video task completed without a file ID',
          'invalid_media_response'
        )
      }
      break
    }
    if (status === 'fail' || status === 'failed') {
      throw new MediaProviderRequestError(502, 'MiniMax video generation failed')
    }
    await wait(2_000, signal)
  }

  const filePayload = await parseMiniMaxPayload(
    await fetch(
      mediaEndpoint(provider.baseUrl, `files/retrieve?file_id=${encodeURIComponent(fileId)}`),
      { headers, signal }
    )
  )
  const downloadUrl = filePayload?.file?.download_url
  if (typeof downloadUrl !== 'string' || !downloadUrl.trim()) {
    throw new MediaProviderRequestError(
      502,
      'MiniMax video file has no download URL',
      'invalid_media_response'
    )
  }
  return fetchVideoAsset(downloadUrl, provider, signal, 'video/mp4')
}

const generateVideoMedia = async ({ provider, model, prompt, size, signal }) => {
  if (isZhipuVideoProvider(provider, model)) {
    return generateZhipuVideoMedia({ provider, model, prompt, size, signal })
  }
  if (isMiniMaxH3VideoModel(model)) {
    return generateMiniMaxH3VideoMedia({ provider, model, prompt, size, signal })
  }
  if (isMiniMaxVideoProvider(provider, model)) {
    return generateMiniMaxLegacyVideoMedia({ provider, model, prompt, size, signal })
  }
  const headers = {
    Authorization: `Bearer ${provider.apiKey}`,
    'Content-Type': 'application/json',
  }
  const accept = provider.videoFormat === 'webm' ? 'video/webm' : 'video/mp4'
  const createResponse = await fetch(mediaEndpoint(provider.baseUrl, 'videos'), {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model,
      prompt,
      size: typeof size === 'string' && size.trim() ? size.trim() : provider.videoSize,
      seconds: provider.videoDuration,
      ...(provider.videoFormat === 'webm' ? { format: 'webm' } : {}),
    }),
    signal,
  })
  if (!createResponse.ok) {
    throw new MediaProviderRequestError(
      createResponse.status,
      await mediaErrorMessage(createResponse)
    )
  }

  const createType = createResponse.headers.get('content-type') || ''
  if (createType.startsWith('video/')) {
    const bytes = await readLimitedBody(createResponse.body, MAX_VIDEO_BYTES)
    return { bytes, contentType: videoMime(bytes, createType) }
  }

  let payload = await createResponse.json()
  const directItem = payload?.data?.[0] ?? payload
  if (typeof directItem?.b64_json === 'string') {
    const bytes = Buffer.from(directItem.b64_json, 'base64')
    return { bytes, contentType: videoMime(bytes) }
  }
  if (typeof directItem?.url === 'string') {
    return fetchVideoAsset(directItem.url, provider, signal, accept)
  }

  const videoId = typeof payload?.id === 'string' ? payload.id.trim() : ''
  if (!videoId) {
    throw new MediaProviderRequestError(
      502,
      'Video provider returned no job ID',
      'invalid_media_response'
    )
  }

  for (;;) {
    if (payload?.status === 'completed' || payload?.status === 'succeeded') {
      break
    }
    if (
      payload?.status === 'failed' ||
      payload?.status === 'error' ||
      payload?.status === 'cancelled'
    ) {
      videoJobError(payload)
    }
    await wait(1_500, signal)
    const statusResponse = await fetch(
      mediaEndpoint(provider.baseUrl, `videos/${encodeURIComponent(videoId)}`),
      { headers: { Authorization: `Bearer ${provider.apiKey}` }, signal }
    )
    if (!statusResponse.ok) {
      throw new MediaProviderRequestError(
        statusResponse.status,
        await mediaErrorMessage(statusResponse)
      )
    }
    payload = await statusResponse.json()
  }

  const completedUrl =
    payload?.content_url ?? payload?.url ?? payload?.output?.url ?? payload?.data?.[0]?.url
  if (typeof completedUrl === 'string') {
    return fetchVideoAsset(completedUrl, provider, signal, accept)
  }

  const contentResponse = await fetch(
    mediaEndpoint(provider.baseUrl, `videos/${encodeURIComponent(videoId)}/content`),
    {
      headers: {
        Authorization: `Bearer ${provider.apiKey}`,
        Accept: accept,
      },
      signal,
    }
  )
  if (!contentResponse.ok) {
    throw new MediaProviderRequestError(
      contentResponse.status,
      await mediaErrorMessage(contentResponse)
    )
  }
  const bytes = await readLimitedBody(contentResponse.body, MAX_VIDEO_BYTES)
  return {
    bytes,
    contentType: videoMime(bytes, contentResponse.headers.get('content-type') || ''),
  }
}

const mediaEndpoint = (baseUrl, endpoint) => `${baseUrl.replace(/\/+$/, '')}/${endpoint}`

const isMiniMaxSpeechModel = (model) => /^speech-\d/i.test(model)

const miniMaxAudioMime = (format) =>
  format === 'wav' ? 'audio/wav' : format === 'pcm' ? 'audio/pcm' : 'audio/mpeg'

const generateMiniMaxSpeechMedia = async ({ provider, model, prompt, voice, signal }) => {
  const audioFormat = ['mp3', 'wav', 'pcm'].includes(provider.audioFormat)
    ? provider.audioFormat
    : 'mp3'
  const response = await fetch(mediaEndpoint(provider.baseUrl, 't2a_v2'), {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${provider.apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      text: prompt,
      stream: false,
      voice_setting: {
        voice_id: voice || provider.defaultVoice,
        speed: 1,
        vol: 1,
        pitch: 0,
      },
      audio_setting: {
        sample_rate: 32_000,
        ...(audioFormat === 'mp3' ? { bitrate: 128_000 } : {}),
        format: audioFormat,
      },
      output_format: 'hex',
    }),
    signal,
  })
  const payload = await parseMiniMaxPayload(response)
  const encodedAudio = typeof payload?.data?.audio === 'string' ? payload.data.audio.trim() : ''
  if (!encodedAudio || encodedAudio.length % 2 !== 0 || !/^[0-9a-f]+$/i.test(encodedAudio)) {
    throw new MediaProviderRequestError(
      502,
      'MiniMax speech provider returned no audio data',
      'invalid_media_response'
    )
  }
  return {
    bytes: Buffer.from(encodedAudio, 'hex'),
    contentType: miniMaxAudioMime(audioFormat),
  }
}

const handleMediaGenerate = async (request, response) => {
  if (request.method !== 'POST') {
    response.setHeader('Allow', 'POST')
    sendError(response, 405, 'Method not allowed', 'method_not_allowed')
    return
  }
  let body
  try {
    body = await readJsonBody(request)
  } catch {
    sendError(response, 400, 'Invalid JSON body', 'invalid_request')
    return
  }
  const providerId = typeof body.providerId === 'string' ? body.providerId : ''
  const storedProvider = (await readMediaProviders()).find((item) => item.id === providerId)
  const provider = storedProvider
    ? { ...storedProvider, ...mediaProviderDefaults(storedProvider) }
    : null
  const model = typeof body.model === 'string' ? body.model.trim() : ''
  const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : ''
  if (!provider || !provider.models.includes(model)) {
    sendError(response, 400, 'Select a valid media provider and model', 'invalid_provider')
    return
  }
  if (!prompt || prompt.length > 20_000) {
    sendError(
      response,
      400,
      'Prompt is required and must be under 20000 characters',
      'invalid_prompt'
    )
    return
  }

  const controller = new AbortController()
  const timeout = setTimeout(
    () => controller.abort(),
    provider.kind === 'video' ? 10 * 60_000 : 120_000
  )
  const abort = () => controller.abort()
  request.once('aborted', abort)
  response.once('close', () => {
    if (!response.writableEnded) {
      abort()
    }
  })

  try {
    const isImage = provider.kind === 'image'
    if (provider.kind === 'video') {
      const video = await generateVideoMedia({
        provider,
        model,
        prompt,
        size: typeof body.size === 'string' ? body.size : undefined,
        signal: controller.signal,
      })
      response.writeHead(200, {
        'Content-Type': video.contentType,
        'Content-Length': video.bytes.length,
        'Cache-Control': 'no-store',
        'X-Media-Provider': encodeURIComponent(provider.name),
        'X-Media-Model': encodeURIComponent(model),
      })
      response.end(video.bytes)
      return
    }
    if (provider.kind === 'audio' && isMiniMaxSpeechModel(model)) {
      const speech = await generateMiniMaxSpeechMedia({
        provider,
        model,
        prompt,
        voice:
          typeof body.voice === 'string' && body.voice.trim()
            ? body.voice.trim()
            : provider.defaultVoice,
        signal: controller.signal,
      })
      response.writeHead(200, {
        'Content-Type': speech.contentType,
        'Content-Length': speech.bytes.length,
        'Cache-Control': 'no-store',
        'X-Media-Provider': encodeURIComponent(provider.name),
        'X-Media-Model': encodeURIComponent(model),
      })
      response.end(speech.bytes)
      return
    }
    const upstream = await fetch(
      mediaEndpoint(provider.baseUrl, isImage ? 'images/generations' : 'audio/speech'),
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${provider.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(
          isImage
            ? {
                model,
                prompt,
                size:
                  typeof body.size === 'string' && body.size.trim()
                    ? body.size.trim()
                    : provider.imageSize,
              }
            : {
                model,
                input: prompt,
                voice:
                  typeof body.voice === 'string' && body.voice.trim()
                    ? body.voice.trim()
                    : provider.defaultVoice,
                response_format: provider.audioFormat,
              }
        ),
        signal: controller.signal,
      }
    )
    if (!upstream.ok) {
      sendError(
        response,
        upstream.status,
        await mediaErrorMessage(upstream),
        'media_provider_error'
      )
      return
    }

    const upstreamType = upstream.headers.get('content-type') || ''
    let bytes
    let contentType
    if (isImage && upstreamType.includes('application/json')) {
      const payload = await upstream.json()
      const item = payload?.data?.[0]
      if (typeof item?.b64_json === 'string') {
        bytes = Buffer.from(item.b64_json, 'base64')
      } else if (typeof item?.url === 'string') {
        const imageUrl = new URL(item.url, `${provider.baseUrl}/`)
        const sameOrigin = imageUrl.origin === new URL(provider.baseUrl).origin
        const imageResponse = await fetch(imageUrl, {
          headers: sameOrigin ? { Authorization: `Bearer ${provider.apiKey}` } : undefined,
          signal: controller.signal,
        })
        if (!imageResponse.ok) {
          sendError(
            response,
            imageResponse.status,
            await mediaErrorMessage(imageResponse),
            'media_provider_error'
          )
          return
        }
        bytes = await readLimitedBody(imageResponse.body)
        contentType = imageResponse.headers.get('content-type') || ''
      } else {
        sendError(response, 502, 'Image provider returned no image data', 'invalid_media_response')
        return
      }
      contentType = imageMime(bytes, contentType)
    } else {
      bytes = await readLimitedBody(upstream.body)
      contentType = isImage
        ? imageMime(bytes, upstreamType)
        : upstreamType.startsWith('audio/')
          ? upstreamType.split(';')[0]
          : 'audio/mpeg'
      if (!isImage && upstreamType.includes('application/json')) {
        const message = bytes.toString('utf8')
        sendError(response, 502, message, 'invalid_media_response')
        return
      }
    }

    response.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': bytes.length,
      'Cache-Control': 'no-store',
      'X-Media-Provider': encodeURIComponent(provider.name),
      'X-Media-Model': encodeURIComponent(model),
    })
    response.end(bytes)
  } catch (error) {
    if (!controller.signal.aborted && !response.destroyed) {
      if (error instanceof MediaProviderRequestError) {
        sendError(response, error.status, error.message, error.code)
      } else {
        sendError(
          response,
          502,
          error instanceof Error ? error.message : 'Unable to reach the media provider',
          'media_provider_network'
        )
      }
    }
  } finally {
    clearTimeout(timeout)
  }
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
      (upstream.headers.get('content-type')?.includes('text/event-stream')
        ? 'no-cache'
        : 'no-store'),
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
  if (candidate !== runtime.distDir && !candidate.startsWith(`${runtime.distDir}${path.sep}`)) {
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
    ...STATIC_SECURITY_HEADERS,
    'Content-Type': MIME_TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream',
    'Cache-Control': url.pathname.startsWith('/static/')
      ? 'public, max-age=31536000, immutable'
      : 'no-cache',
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
      if (url.pathname === SPEECH_CONFIG_PATH) {
        await handleSpeechRecognitionConfig(request, response)
        return
      }
      if (url.pathname === SPEECH_TRANSCRIBE_PATH) {
        await handleSpeechTranscribe(request, response)
        return
      }
      if (url.pathname === LM_STUDIO_CONFIG_PATH || url.pathname === LM_STUDIO_MODELS_PATH) {
        await handleLmStudioConfig(request, response, url)
        return
      }
      if (url.pathname === LM_STUDIO_CHAT_PATH) {
        await handleLmStudioChat(request, response)
        return
      }
      if (url.pathname === STRATA_CONFIG_PATH) {
        await strataServer.handleConfig(request, response, 'config')
        return
      }
      if (url.pathname === STRATA_MODELS_PATH) {
        await strataServer.handleConfig(request, response, 'models')
        return
      }
      if (url.pathname === STRATA_CHAT_PATH) {
        await strataServer.handleChat(request, response)
        return
      }
      if (
        url.pathname === MEDIA_PROVIDERS_PATH ||
        url.pathname.startsWith(`${MEDIA_PROVIDERS_PATH}/`) ||
        url.pathname === MEDIA_GENERATE_PATH
      ) {
        if (url.pathname === MEDIA_GENERATE_PATH) {
          await handleMediaGenerate(request, response)
        } else {
          await handleMediaProviders(request, response, url)
        }
        return
      }
      if (url.pathname === '/api/media/comfyui' || url.pathname.startsWith('/api/media/comfyui/')) {
        await runtime.comfyuiMedia.handle(request, response, url)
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
  runtime.comfyuiMedia = createComfyUIMediaAdapter({ dataDir: runtime.dataDir })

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
