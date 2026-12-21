const MAX_JSON_BODY = 128 * 1024
const MAX_CHAT_JSON_BODY = 16 * 1024 * 1024
const MAX_MODELS = 32
const MAX_IMAGES = 4
const MAX_IMAGE_BYTES = 8 * 1024 * 1024
const MAX_IMAGES_TOTAL_BYTES = 10 * 1024 * 1024

class LocalLlmRequestError extends Error {
  constructor(status, message, code) {
    super(message)
    this.name = 'LocalLlmRequestError'
    this.status = status
    this.code = code
  }
}

const isRequestError = (error) =>
  error instanceof Error && Number.isInteger(error.status) && typeof error.code === 'string'

const providerCode = (provider, suffix) => `${provider.codePrefix}_${suffix}`

export const createLocalLlmServer = (
  provider,
  { readJsonBody, readStoredConfig, sendError, sendJson, writeStoredConfig }
) => {
  const error = (status, message, suffix) =>
    new LocalLlmRequestError(status, message, providerCode(provider, suffix))

  const normalizeContextWindow = (value) => {
    const contextWindow = Number(value)
    if (!Number.isSafeInteger(contextWindow) || contextWindow < 1024 || contextWindow > 2_000_000) {
      throw error(
        400,
        'Context window must be a whole number between 1024 and 2000000',
        'invalid_context_window'
      )
    }
    return contextWindow
  }

  const normalizeImageSupport = (value) => {
    if (value === undefined) {
      return false
    }
    if (typeof value !== 'boolean') {
      throw error(
        400,
        `${provider.label} image support must be true or false`,
        'invalid_image_support'
      )
    }
    return value
  }

  const normalizeModel = (value) => {
    const model = typeof value === 'string' ? value.trim() : ''
    const hasControlCharacter = [...model].some((character) => {
      const code = character.charCodeAt(0)
      return code < 32 || code === 127
    })
    if (!model || model.length > 300 || hasControlCharacter) {
      throw error(400, `Select a valid ${provider.label} model`, 'invalid_model')
    }
    return model
  }

  const normalizeApiKey = (value) => {
    if (typeof value !== 'string') {
      throw error(400, `${provider.label} API Key must be text`, 'invalid_api_key')
    }
    const apiKey = value.trim()
    if (!apiKey || apiKey.length > 4096 || /[\r\n]/.test(apiKey)) {
      throw error(400, `Enter a valid ${provider.label} API Key`, 'invalid_api_key')
    }
    return apiKey
  }

  const normalizeProfiles = (value) => {
    if (!Array.isArray(value) || value.length === 0 || value.length > MAX_MODELS) {
      throw error(
        400,
        `Configure between 1 and ${MAX_MODELS} ${provider.label} models`,
        'invalid_models'
      )
    }
    const models = []
    const seen = new Set()
    for (const item of value) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) {
        throw error(
          400,
          `Each ${provider.label} model must be configured separately`,
          'invalid_models'
        )
      }
      const profile = {
        model: normalizeModel(item.model),
        contextWindow: normalizeContextWindow(item.contextWindow),
        supportsImages: normalizeImageSupport(item.supportsImages),
      }
      if (seen.has(profile.model)) {
        throw error(
          400,
          `Each ${provider.label} model can be configured only once`,
          'duplicate_model'
        )
      }
      seen.add(profile.model)
      models.push(profile)
    }
    return models
  }

  const normalizeMaxTokens = (value) => {
    if (value === undefined) {
      return undefined
    }
    const maxTokens = Number(value)
    if (!Number.isSafeInteger(maxTokens) || maxTokens < 1 || maxTokens > 8192) {
      throw error(400, 'Max tokens must be a whole number between 1 and 8192', 'invalid_max_tokens')
    }
    return maxTokens
  }

  const normalizeReasoningEffort = (value) => {
    if (value === undefined) {
      return undefined
    }
    if (!['none', 'minimal', 'low', 'medium', 'high'].includes(value)) {
      throw error(400, `Invalid ${provider.label} reasoning effort`, 'invalid_reasoning_effort')
    }
    return value
  }

  const readConfig = async () => {
    const storedConfig = await readStoredConfig()
    const stored =
      storedConfig[provider.storageKey] && typeof storedConfig[provider.storageKey] === 'object'
        ? storedConfig[provider.storageKey]
        : provider.defaultConfig
    let baseUrl = provider.defaultConfig.baseUrl
    try {
      baseUrl = provider.normalizeBaseUrl(stored.baseUrl)
    } catch {
      // 损坏的地址配置回退到默认本机地址。
    }
    const models = []
    const seen = new Set()
    const storedModels = Array.isArray(stored.models) ? stored.models : []
    for (const item of storedModels.slice(0, MAX_MODELS)) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) {
        continue
      }
      try {
        const contextWindow = Number(item.contextWindow)
        const profile = {
          model: normalizeModel(item.model),
          contextWindow:
            Number.isSafeInteger(contextWindow) &&
            contextWindow >= 1024 &&
            contextWindow <= 2_000_000
              ? contextWindow
              : provider.defaultConfig.contextWindow,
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
        const model = normalizeModel(stored.model)
        models.push({
          model,
          contextWindow:
            Number.isSafeInteger(contextWindow) &&
            contextWindow >= 1024 &&
            contextWindow <= 2_000_000
              ? contextWindow
              : provider.defaultConfig.contextWindow,
          supportsImages: stored.supportsImages === true,
        })
      } catch {
        // 尚未配置模型或旧配置损坏时保持未配置状态。
      }
    }
    const storedModel =
      typeof stored.model === 'string' && stored.model.trim().length <= 300
        ? stored.model.trim()
        : ''
    const defaultProfile = models.find((profile) => profile.model === storedModel) ??
      models[0] ?? {
        model: '',
        contextWindow: provider.defaultConfig.contextWindow,
        supportsImages: false,
      }
    return {
      baseUrl,
      model: defaultProfile.model,
      contextWindow: defaultProfile.contextWindow,
      supportsImages: defaultProfile.supportsImages,
      models,
      apiKey: provider.supportsApiKey && typeof stored.apiKey === 'string' ? stored.apiKey : '',
    }
  }

  const publicConfig = (config) => ({
    baseUrl: config.baseUrl,
    model: config.model,
    contextWindow: config.contextWindow,
    supportsImages: config.supportsImages,
    models: config.models,
    configured: config.models.length > 0,
    ...(provider.supportsApiKey ? { apiKeyConfigured: Boolean(config.apiKey) } : {}),
  })

  const saveConfig = async (config) => {
    const stored = await readStoredConfig()
    const value = {
      baseUrl: config.baseUrl,
      model: config.model,
      contextWindow: config.contextWindow,
      supportsImages: config.supportsImages,
      models: config.models,
      ...(provider.supportsApiKey && config.apiKey ? { apiKey: config.apiKey } : {}),
    }
    await writeStoredConfig({ ...stored, [provider.storageKey]: value })
  }

  const sendRequestError = (response, failure) => {
    if (isRequestError(failure)) {
      sendError(response, failure.status, failure.message, failure.code)
      return
    }
    sendError(
      response,
      502,
      failure instanceof Error ? failure.message : `${provider.label} request failed`,
      providerCode(provider, 'request_failed')
    )
  }

  const readJsonObject = async (request, limit) => {
    if (!request.headers['content-type']?.toLowerCase().startsWith('application/json')) {
      throw error(
        415,
        `${provider.label} requests must use application/json`,
        'unsupported_content_type'
      )
    }
    try {
      const body = await readJsonBody(request, limit)
      if (!body || typeof body !== 'object' || Array.isArray(body)) {
        throw new SyntaxError('JSON object required')
      }
      return body
    } catch (failure) {
      if (failure instanceof Error && failure.message === 'Request body is too large') {
        throw error(413, `${provider.label} request body is too large`, 'request_too_large')
      }
      throw error(400, 'Invalid JSON body', 'invalid_request')
    }
  }

  const handleConfig = async (request, response, kind) => {
    if (kind === 'config') {
      if (request.method === 'GET') {
        sendJson(response, 200, publicConfig(await readConfig()))
        return
      }
      if (request.method === 'POST') {
        try {
          const body = await readJsonObject(request, MAX_JSON_BODY)
          const existing = await readConfig()
          const baseUrl = provider.normalizeBaseUrl(body.baseUrl)
          const models =
            body.models === undefined
              ? [
                  {
                    model: normalizeModel(body.model),
                    contextWindow: normalizeContextWindow(body.contextWindow),
                    supportsImages: normalizeImageSupport(body.supportsImages),
                  },
                ]
              : normalizeProfiles(body.models)
          const requestedDefault =
            body.models === undefined ? models[0].model : normalizeModel(body.model)
          const defaultProfile = models.find((profile) => profile.model === requestedDefault)
          if (!defaultProfile) {
            throw error(
              400,
              `The default ${provider.label} model must be included in the configured models`,
              'invalid_default_model'
            )
          }
          let apiKey = existing.apiKey
          if (provider.supportsApiKey) {
            if (body.clearApiKey === true) {
              if (typeof body.apiKey === 'string' && body.apiKey.trim()) {
                throw error(
                  400,
                  `Enter a new ${provider.label} API Key or remove the saved one, not both`,
                  'invalid_api_key'
                )
              }
              apiKey = ''
            } else if (body.apiKey !== undefined) {
              apiKey = normalizeApiKey(body.apiKey)
            }
          }
          const config = {
            baseUrl,
            model: defaultProfile.model,
            contextWindow: defaultProfile.contextWindow,
            supportsImages: defaultProfile.supportsImages,
            models,
            apiKey,
          }
          await saveConfig(config)
          sendJson(response, 200, publicConfig(config))
        } catch (failure) {
          sendRequestError(response, failure)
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
      const body = await readJsonObject(request, MAX_JSON_BODY)
      const existing = await readConfig()
      const baseUrl =
        typeof body.baseUrl === 'string' && body.baseUrl.trim() ? body.baseUrl : existing.baseUrl
      const apiKey =
        provider.supportsApiKey && typeof body.apiKey === 'string' && body.apiKey.trim()
          ? normalizeApiKey(body.apiKey)
          : provider.supportsApiKey
            ? existing.apiKey
            : undefined
      const modelList = await provider.listModels(baseUrl, apiKey, controller.signal)
      sendJson(response, 200, modelList)
    } catch (failure) {
      sendRequestError(response, failure)
    }
  }

  const parseImage = (value, totals) => {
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
      throw error(400, `${provider.label} images must be valid PNG or JPEG data`, 'invalid_image')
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
      throw error(
        400,
        `${provider.label} image data does not match its declared format`,
        'invalid_image'
      )
    }
    if (bytes.length > MAX_IMAGE_BYTES) {
      throw error(413, `Each ${provider.label} image must be 8 MB or smaller`, 'image_too_large')
    }
    totals.count += 1
    totals.bytes += bytes.length
    if (totals.count > MAX_IMAGES) {
      throw error(400, `${provider.label} accepts at most 4 images per request`, 'too_many_images')
    }
    if (totals.bytes > MAX_IMAGES_TOTAL_BYTES) {
      throw error(413, `${provider.label} images must total 10 MB or less`, 'images_too_large')
    }
    return {
      name: value.name.trim(),
      mimeType: value.mimeType,
      dataBase64: bytes.toString('base64'),
    }
  }

  const parseMessages = (value) => {
    if (!Array.isArray(value) || value.length === 0 || value.length > 2000) {
      throw error(400, `${provider.label} chat requires at least one message`, 'invalid_messages')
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
        throw error(400, `${provider.label} chat contains an invalid message`, 'invalid_messages')
      }
      characters += message.content.length
      if (characters > MAX_CHAT_JSON_BODY) {
        throw error(413, `${provider.label} chat context is too large`, 'context_too_large')
      }
      const images = Array.isArray(message.images)
        ? message.images.map((image) => parseImage(image, imageTotals))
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
      throw error(400, `${provider.label} chat requires a user message`, 'invalid_messages')
    }
    return messages
  }

  const writeEvent = (response, event, data) =>
    response.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)

  const handleChat = async (request, response) => {
    if (request.method !== 'POST') {
      response.setHeader('Allow', 'POST')
      sendError(response, 405, 'Method not allowed', 'method_not_allowed')
      return
    }
    let stream
    const controller = new AbortController()
    request.once('aborted', () => controller.abort())
    response.once('close', () => {
      if (!response.writableEnded) {
        controller.abort()
      }
    })
    try {
      const body = await readJsonObject(request, MAX_CHAT_JSON_BODY)
      const config = await readConfig()
      if (config.models.length === 0) {
        throw error(
          400,
          `Configure ${provider.label} before starting a local chat`,
          'not_configured'
        )
      }
      const requestedModel = normalizeModel(body.model)
      const modelProfile = config.models.find((profile) => profile.model === requestedModel)
      if (!modelProfile) {
        throw error(400, `Select a configured ${provider.label} model`, 'model_not_configured')
      }
      const messages = parseMessages(body.messages)
      if (!modelProfile.supportsImages && messages.some((message) => message.images?.length)) {
        throw error(
          400,
          `Image input is not enabled for the selected ${provider.label} model`,
          'images_not_enabled'
        )
      }
      stream = await provider.openChat({
        baseUrl: config.baseUrl,
        apiKey: config.apiKey || undefined,
        model: requestedModel,
        messages,
        maxTokens: normalizeMaxTokens(body.maxTokens),
        reasoningEffort: normalizeReasoningEffort(body.reasoningEffort),
        signal: controller.signal,
      })
    } catch (failure) {
      if (!response.destroyed) {
        sendRequestError(response, failure)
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
        if (!writeEvent(response, event.type, event) && !response.destroyed) {
          await new Promise((resolve) => response.once('drain', resolve))
        }
      }
    } catch (failure) {
      if (!controller.signal.aborted && !response.destroyed) {
        writeEvent(response, 'error', {
          type: 'error',
          code: isRequestError(failure) ? failure.code : providerCode(provider, 'stream_failed'),
          message: failure instanceof Error ? failure.message : `${provider.label} stream failed`,
        })
      }
    } finally {
      if (!response.destroyed) {
        response.end()
      }
    }
  }

  return { handleChat, handleConfig, readConfig }
}
