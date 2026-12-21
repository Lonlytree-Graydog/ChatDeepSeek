const REQUEST_TIMEOUT = 20_000
const STREAM_TIMEOUT = 120_000
const MAX_MODELS_RESPONSE_BYTES = 2 * 1024 * 1024
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]'])

export class LocalOpenAIRequestError extends Error {
  constructor(status, message, code) {
    super(message)
    this.name = 'LocalOpenAIRequestError'
    this.status = status
    this.code = code
  }
}

const providerCode = (provider, suffix) => `${provider.codePrefix}_${suffix}`

export const normalizeLocalOpenAIBaseUrl = ({ value, label, invalidCode }) => {
  if (typeof value !== 'string' || !value.trim()) {
    throw new LocalOpenAIRequestError(400, `${label} server address is required`, invalidCode)
  }
  let url
  try {
    url = new URL(value.trim())
  } catch {
    throw new LocalOpenAIRequestError(400, `Enter a valid ${label} server address`, invalidCode)
  }
  if (
    (url.protocol !== 'http:' && url.protocol !== 'https:') ||
    !LOOPBACK_HOSTS.has(url.hostname.toLowerCase()) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new LocalOpenAIRequestError(
      400,
      `${label} must use a loopback HTTP or HTTPS address without credentials or query parameters`,
      invalidCode
    )
  }
  let pathname = url.pathname.replace(/\/+$/, '')
  if (!pathname) {
    pathname = '/v1'
  }
  return `${url.origin}${pathname}`
}

const readErrorMessage = async (response) => {
  const text = await response.text().catch(() => '')
  try {
    const body = JSON.parse(text)
    const message =
      body && typeof body === 'object' && body.error && typeof body.error.message === 'string'
        ? body.error.message
        : typeof body?.message === 'string'
          ? body.message
          : ''
    if (message) {
      return message
    }
  } catch {
    // 非 JSON 错误体直接使用正文。
  }
  return text.trim() || response.statusText || 'Local model request failed'
}

const createRequestSignal = (parentSignal, timeout) => {
  const controller = new AbortController()
  let timedOut = false
  const abort = () => controller.abort(parentSignal.reason)
  if (parentSignal?.aborted) {
    abort()
  } else {
    parentSignal?.addEventListener('abort', abort, { once: true })
  }
  const timer = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, timeout)
  return {
    controller,
    timedOut: () => timedOut,
    dispose() {
      clearTimeout(timer)
      parentSignal?.removeEventListener('abort', abort)
    },
  }
}

const fetchLocal = async (url, init, parentSignal, timeout, provider) => {
  const requestSignal = createRequestSignal(parentSignal, timeout)
  try {
    return await fetch(url, {
      redirect: 'error',
      ...init,
      signal: requestSignal.controller.signal,
    })
  } catch (error) {
    if (parentSignal?.aborted) {
      throw parentSignal.reason ?? error
    }
    if (requestSignal.timedOut()) {
      throw new LocalOpenAIRequestError(
        504,
        `${provider.label} did not respond in time`,
        providerCode(provider, 'timeout')
      )
    }
    throw new LocalOpenAIRequestError(
      502,
      `Unable to reach ${provider.label}. Check that its local server is running and the address is correct.`,
      providerCode(provider, 'unavailable')
    )
  } finally {
    requestSignal.dispose()
  }
}

const readLimitedResponse = async (response, limit, provider) => {
  const chunks = []
  let size = 0
  for await (const chunk of response.body ?? []) {
    size += chunk.byteLength
    if (size > limit) {
      throw new LocalOpenAIRequestError(
        502,
        `${provider.label} returned an unexpectedly large model list`,
        providerCode(provider, 'models_too_large')
      )
    }
    chunks.push(Buffer.from(chunk))
  }
  return Buffer.concat(chunks).toString('utf8')
}

const validContextWindow = (value) => {
  const contextWindow = Number(value)
  return Number.isSafeInteger(contextWindow) && contextWindow >= 1024 && contextWindow <= 2_000_000
    ? contextWindow
    : undefined
}

const modelMetadata = (item) => {
  const contextWindow =
    validContextWindow(item?.limit?.context) ??
    validContextWindow(item?.context_length) ??
    validContextWindow(item?.max_context_length) ??
    validContextWindow(item?.max_model_len) ??
    validContextWindow(item?.meta?.n_ctx)
  const inputModalities = Array.isArray(item?.architecture?.input_modalities)
    ? item.architecture.input_modalities
    : []
  return {
    id: typeof item?.id === 'string' ? item.id.trim() : '',
    ...(contextWindow === undefined ? {} : { contextWindow }),
    ...(inputModalities.length === 0
      ? {}
      : {
          supportsImages: inputModalities.some((value) =>
            ['image', 'images', 'vision'].includes(String(value).toLowerCase())
          ),
        }),
  }
}

export const listOpenAIModels = async ({ baseUrl, apiKey, signal, provider }) => {
  const normalized = provider.normalizeBaseUrl(baseUrl)
  const response = await fetchLocal(
    `${normalized}/models`,
    {
      method: 'GET',
      headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : undefined,
    },
    signal,
    REQUEST_TIMEOUT,
    provider
  )
  if (!response.ok) {
    throw new LocalOpenAIRequestError(
      response.status,
      await readErrorMessage(response),
      providerCode(provider, 'models_failed')
    )
  }
  let body
  try {
    body = JSON.parse(await readLimitedResponse(response, MAX_MODELS_RESPONSE_BYTES, provider))
  } catch (error) {
    if (error instanceof LocalOpenAIRequestError) {
      throw error
    }
    throw new LocalOpenAIRequestError(
      502,
      `${provider.label} returned an invalid model list`,
      providerCode(provider, 'invalid_models')
    )
  }
  const items = Array.isArray(body) ? body : Array.isArray(body?.data) ? body.data : null
  if (!items) {
    throw new LocalOpenAIRequestError(
      502,
      `${provider.label} returned an invalid model list`,
      providerCode(provider, 'invalid_models')
    )
  }
  const seen = new Set()
  const models = []
  for (const item of items) {
    const metadata = modelMetadata(typeof item === 'string' ? { id: item } : item)
    if (!metadata.id || metadata.id.length > 300 || seen.has(metadata.id)) {
      continue
    }
    seen.add(metadata.id)
    const { id, ...capabilities } = metadata
    models.push({ model: id, ...capabilities })
  }
  return models
}

class ServerSentEventDecoder {
  constructor() {
    this.buffer = ''
    this.data = ''
    this.hasData = false
    this.eventType = ''
  }

  push(text) {
    this.buffer += text
    const events = []
    const lineBreak = /\r\n|\r|\n/g
    let lineStart = 0
    for (let match = lineBreak.exec(this.buffer); match; match = lineBreak.exec(this.buffer)) {
      if (match[0] === '\r' && lineBreak.lastIndex === this.buffer.length) {
        break
      }
      const event = this.processLine(this.buffer.slice(lineStart, match.index))
      if (event) {
        events.push(event)
      }
      lineStart = lineBreak.lastIndex
    }
    this.buffer = this.buffer.slice(lineStart)
    return events
  }

  end() {
    const event = this.buffer.endsWith('\r') ? this.processLine(this.buffer.slice(0, -1)) : null
    this.buffer = ''
    this.data = ''
    this.hasData = false
    this.eventType = ''
    return event ? [event] : []
  }

  processLine(line) {
    if (line === '') {
      return this.dispatch()
    }
    if (line.startsWith(':')) {
      return null
    }
    const colon = line.indexOf(':')
    const field = colon === -1 ? line : line.slice(0, colon)
    let value = colon === -1 ? '' : line.slice(colon + 1)
    if (value.startsWith(' ')) {
      value = value.slice(1)
    }
    if (field === 'data') {
      this.data = this.hasData ? `${this.data}\n${value}` : value
      this.hasData = true
    } else if (field === 'event') {
      this.eventType = value
    }
    return null
  }

  dispatch() {
    const event = this.hasData ? { event: this.eventType || 'message', data: this.data } : null
    this.data = ''
    this.hasData = false
    this.eventType = ''
    return event
  }
}

const finishReason = (value) => {
  if (value === 'length') {
    return 'length'
  }
  if (value === 'content_filter') {
    return 'content_filter'
  }
  if (value === 'tool_calls' || value === 'function_call') {
    return 'unsupported_tool_call'
  }
  return 'stop'
}

const consumeEvent = (event, provider) => {
  const data = event.data.trim()
  if (!data) {
    return []
  }
  if (data === '[DONE]') {
    return [{ type: 'done' }]
  }
  let payload
  try {
    payload = JSON.parse(data)
  } catch {
    throw new LocalOpenAIRequestError(
      502,
      `${provider.label} returned an invalid stream event`,
      providerCode(provider, 'invalid_stream')
    )
  }
  if (payload?.error) {
    const message =
      typeof payload.error === 'string'
        ? payload.error
        : typeof payload.error.message === 'string'
          ? payload.error.message
          : `${provider.label} stream failed`
    throw new LocalOpenAIRequestError(502, message, providerCode(provider, 'stream_error'))
  }
  const output = []
  const choice = Array.isArray(payload?.choices) ? payload.choices[0] : undefined
  const thinking =
    [choice?.delta?.reasoning_content, choice?.delta?.reasoning, choice?.delta?.thinking].find(
      (value) => typeof value === 'string' && value
    ) ?? ''
  if (thinking) {
    output.push({ type: 'thinking', text: thinking })
  }
  if (typeof choice?.delta?.content === 'string' && choice.delta.content) {
    output.push({ type: 'delta', text: choice.delta.content })
  }
  if (typeof choice?.finish_reason === 'string' && choice.finish_reason) {
    output.push({ type: 'finish', reason: finishReason(choice.finish_reason) })
  }
  if (payload?.usage && typeof payload.usage === 'object') {
    const promptTokens = Number(payload.usage.prompt_tokens)
    const completionTokens = Number(payload.usage.completion_tokens)
    if (Number.isFinite(promptTokens) && Number.isFinite(completionTokens)) {
      output.push({
        type: 'usage',
        promptTokens,
        completionTokens,
        cachedTokens: Number.isFinite(Number(payload.usage.prompt_tokens_details?.cached_tokens))
          ? Number(payload.usage.prompt_tokens_details.cached_tokens)
          : 0,
      })
    }
  }
  return output
}

const readStream = async function* (response, parentSignal, provider) {
  if (!response.body || !response.headers.get('content-type')?.includes('text/event-stream')) {
    throw new LocalOpenAIRequestError(
      502,
      `${provider.label} did not return a streaming chat response`,
      providerCode(provider, 'invalid_stream')
    )
  }
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  const events = new ServerSentEventDecoder()
  let pendingFinish = null
  let receivedOutput = false
  const onAbort = () => {
    reader.cancel(parentSignal.reason).catch(() => {})
  }
  parentSignal?.addEventListener('abort', onAbort, { once: true })
  try {
    for (;;) {
      const result = await new Promise((resolve, reject) => {
        let timedOut = false
        const timer = setTimeout(() => {
          timedOut = true
          reader.cancel().catch(() => {})
          reject(
            new LocalOpenAIRequestError(
              504,
              `${provider.label} stopped responding`,
              providerCode(provider, 'timeout')
            )
          )
        }, STREAM_TIMEOUT)
        reader.read().then(
          (value) => {
            clearTimeout(timer)
            resolve(value)
          },
          (error) => {
            clearTimeout(timer)
            if (timedOut || parentSignal?.aborted) {
              reject(
                parentSignal?.reason ??
                  new LocalOpenAIRequestError(
                    504,
                    `${provider.label} stopped responding`,
                    providerCode(provider, 'timeout')
                  )
              )
              return
            }
            reject(error)
          }
        )
      })
      if (result.done) {
        for (const event of [...events.push(decoder.decode()), ...events.end()]) {
          for (const output of consumeEvent(event, provider)) {
            if (output.type === 'delta' || output.type === 'thinking') {
              receivedOutput = true
              yield output
            } else if (output.type === 'usage') {
              yield output
            } else if (output.type === 'finish') {
              pendingFinish = output.reason
            }
          }
        }
        break
      }
      for (const event of events.push(decoder.decode(result.value, { stream: true }))) {
        for (const output of consumeEvent(event, provider)) {
          if (output.type === 'delta' || output.type === 'thinking') {
            receivedOutput = true
            yield output
          } else if (output.type === 'usage') {
            yield output
          } else if (output.type === 'finish') {
            pendingFinish = output.reason
          } else if (output.type === 'done') {
            if (!receivedOutput) {
              throw new LocalOpenAIRequestError(
                502,
                `${provider.label} returned no output content`,
                providerCode(provider, 'empty_response')
              )
            }
            yield { type: 'finish', reason: pendingFinish ?? 'stop' }
            return
          }
        }
      }
    }
    if (pendingFinish === null) {
      throw new LocalOpenAIRequestError(
        502,
        `${provider.label} stream ended before the response was complete`,
        providerCode(provider, 'interrupted')
      )
    }
    if (!receivedOutput) {
      throw new LocalOpenAIRequestError(
        502,
        `${provider.label} returned no output content`,
        providerCode(provider, 'empty_response')
      )
    }
    yield { type: 'finish', reason: pendingFinish }
  } finally {
    parentSignal?.removeEventListener('abort', onAbort)
    if (!reader.closed) {
      reader.cancel().catch(() => {})
    }
    reader.releaseLock()
  }
}

export const openLocalOpenAIChat = async ({
  baseUrl,
  apiKey,
  model,
  messages,
  maxTokens,
  reasoningEffort,
  signal,
  provider,
}) => {
  const normalized = provider.normalizeBaseUrl(baseUrl)
  if (typeof model !== 'string' || !model.trim()) {
    throw new LocalOpenAIRequestError(
      400,
      `Select a ${provider.label} model before sending`,
      providerCode(provider, 'model_missing')
    )
  }
  const wireMessages = messages.map((message) => {
    if (!Array.isArray(message.images) || message.images.length === 0) {
      return { role: message.role, content: message.content }
    }
    return {
      role: message.role,
      content: [
        ...(message.content ? [{ type: 'text', text: message.content }] : []),
        ...message.images.map((image) => ({
          type: 'image_url',
          image_url: { url: `data:${image.mimeType};base64,${image.dataBase64}` },
        })),
      ],
    }
  })
  const response = await fetchLocal(
    `${normalized}/chat/completions`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
        ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
      },
      body: JSON.stringify({
        model: model.trim(),
        messages: wireMessages,
        stream: true,
        stream_options: { include_usage: true },
        ...(maxTokens === undefined ? {} : { max_tokens: maxTokens }),
        ...(reasoningEffort === undefined ? {} : { reasoning_effort: reasoningEffort }),
      }),
    },
    signal,
    STREAM_TIMEOUT,
    provider
  )
  if (!response.ok) {
    throw new LocalOpenAIRequestError(
      response.status,
      await readErrorMessage(response),
      providerCode(provider, 'chat_failed')
    )
  }
  return readStream(response, signal, provider)
}
