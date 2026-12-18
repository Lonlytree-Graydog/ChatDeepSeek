const DEFAULT_LM_STUDIO_BASE_URL = 'http://127.0.0.1:1234/v1'
const REQUEST_TIMEOUT = 20_000
const STREAM_TIMEOUT = 120_000
const MAX_MODELS_RESPONSE_BYTES = 2 * 1024 * 1024

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]'])

export class LmStudioRequestError extends Error {
  constructor(status, message, code = 'lm_studio_request_failed') {
    super(message)
    this.name = 'LmStudioRequestError'
    this.status = status
    this.code = code
  }
}

export const normalizeLmStudioBaseUrl = (value) => {
  if (typeof value !== 'string' || !value.trim()) {
    throw new LmStudioRequestError(
      400,
      'LM Studio server address is required',
      'invalid_lm_studio_url'
    )
  }
  let url
  try {
    url = new URL(value.trim())
  } catch {
    throw new LmStudioRequestError(
      400,
      'Enter a valid LM Studio server address',
      'invalid_lm_studio_url'
    )
  }
  if (
    (url.protocol !== 'http:' && url.protocol !== 'https:') ||
    !LOOPBACK_HOSTS.has(url.hostname.toLowerCase()) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new LmStudioRequestError(
      400,
      'LM Studio must use a loopback HTTP or HTTPS address without credentials or query parameters',
      'invalid_lm_studio_url'
    )
  }
  let pathname = url.pathname.replace(/\/+$/, '')
  if (!pathname) {
    pathname = '/v1'
  }
  return `${url.origin}${pathname}`
}

export const DEFAULT_LM_STUDIO_ADDRESS = DEFAULT_LM_STUDIO_BASE_URL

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
  return text.trim() || response.statusText || 'LM Studio request failed'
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

const fetchLmStudio = async (url, init, parentSignal, timeout) => {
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
      throw new LmStudioRequestError(504, 'LM Studio did not respond in time', 'lm_studio_timeout')
    }
    throw new LmStudioRequestError(
      502,
      'Unable to reach LM Studio. Check that Local Server is running and the address is correct.',
      'lm_studio_unavailable'
    )
  } finally {
    requestSignal.dispose()
  }
}

const readLimitedResponse = async (response, limit) => {
  const chunks = []
  let size = 0
  for await (const chunk of response.body ?? []) {
    size += chunk.byteLength
    if (size > limit) {
      throw new LmStudioRequestError(
        502,
        'LM Studio returned an unexpectedly large model list',
        'lm_studio_models_too_large'
      )
    }
    chunks.push(Buffer.from(chunk))
  }
  return Buffer.concat(chunks).toString('utf8')
}

const listLmStudioVisionModels = async (normalizedBaseUrl, signal) => {
  try {
    const nativeUrl = new URL(normalizedBaseUrl)
    const apiRoot = nativeUrl.pathname.replace(/\/v1$/, '')
    nativeUrl.pathname = `${apiRoot}/api/v0/models`
    nativeUrl.search = ''
    nativeUrl.hash = ''
    const response = await fetchLmStudio(
      nativeUrl.toString(),
      { method: 'GET' },
      signal,
      REQUEST_TIMEOUT
    )
    if (!response.ok) {
      return []
    }
    const body = JSON.parse(await readLimitedResponse(response, MAX_MODELS_RESPONSE_BYTES))
    return Array.isArray(body?.data)
      ? body.data
          .filter((model) => model?.type === 'vlm' && typeof model.id === 'string')
          .map((model) => model.id.trim())
          .filter(Boolean)
      : []
  } catch {
    // 原生模型接口是能力推断的可选增强，不能影响兼容模型列表。
    return []
  }
}

export const listLmStudioModels = async (baseUrl, signal) => {
  const normalized = normalizeLmStudioBaseUrl(baseUrl)
  const response = await fetchLmStudio(
    `${normalized}/models`,
    { method: 'GET' },
    signal,
    REQUEST_TIMEOUT
  )
  if (!response.ok) {
    throw new LmStudioRequestError(
      response.status,
      await readErrorMessage(response),
      'lm_studio_models_failed'
    )
  }
  let body
  try {
    body = JSON.parse(await readLimitedResponse(response, MAX_MODELS_RESPONSE_BYTES))
  } catch (error) {
    if (error instanceof LmStudioRequestError) {
      throw error
    }
    throw new LmStudioRequestError(
      502,
      'LM Studio returned an invalid model list',
      'lm_studio_invalid_models'
    )
  }
  const items = Array.isArray(body) ? body : Array.isArray(body?.data) ? body.data : null
  if (!items) {
    throw new LmStudioRequestError(
      502,
      'LM Studio returned an invalid model list',
      'lm_studio_invalid_models'
    )
  }
  const models = [
    ...new Set(
      items
        .map((item) => (typeof item === 'string' ? item : item?.id))
        .filter((id) => typeof id === 'string' && id.trim())
        .map((id) => id.trim())
    ),
  ]
  return {
    models,
    visionModels: await listLmStudioVisionModels(normalized, signal),
  }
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

const readStream = async function* (response, parentSignal) {
  if (!response.body || !response.headers.get('content-type')?.includes('text/event-stream')) {
    throw new LmStudioRequestError(
      502,
      'LM Studio did not return a streaming chat response',
      'lm_studio_invalid_stream'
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
          reject(new LmStudioRequestError(504, 'LM Studio stopped responding', 'lm_studio_timeout'))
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
                  new LmStudioRequestError(504, 'LM Studio stopped responding')
              )
              return
            }
            reject(error)
          }
        )
      })
      if (result.done) {
        for (const event of [...events.push(decoder.decode()), ...events.end()]) {
          for (const output of consumeEvent(event)) {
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
        for (const output of consumeEvent(event)) {
          if (output.type === 'delta' || output.type === 'thinking') {
            receivedOutput = true
            yield output
          } else if (output.type === 'usage') {
            yield output
          } else if (output.type === 'finish') {
            pendingFinish = output.reason
          } else if (output.type === 'done') {
            if (!receivedOutput) {
              throw new LmStudioRequestError(
                502,
                'LM Studio returned no output content',
                'lm_studio_empty_response'
              )
            }
            yield { type: 'finish', reason: pendingFinish ?? 'stop' }
            return
          }
        }
      }
    }
    if (pendingFinish === null) {
      throw new LmStudioRequestError(
        502,
        'LM Studio stream ended before the response was complete',
        'lm_studio_interrupted'
      )
    }
    if (!receivedOutput) {
      throw new LmStudioRequestError(
        502,
        'LM Studio returned no output content',
        'lm_studio_empty_response'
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

const consumeEvent = (event) => {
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
    throw new LmStudioRequestError(
      502,
      'LM Studio returned an invalid stream event',
      'lm_studio_invalid_stream'
    )
  }
  if (payload?.error) {
    const message =
      typeof payload.error === 'string'
        ? payload.error
        : typeof payload.error.message === 'string'
          ? payload.error.message
          : 'LM Studio stream failed'
    throw new LmStudioRequestError(502, message, 'lm_studio_stream_error')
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

export const openLmStudioChat = async ({
  baseUrl,
  model,
  messages,
  maxTokens,
  reasoningEffort,
  signal,
}) => {
  const normalized = normalizeLmStudioBaseUrl(baseUrl)
  if (typeof model !== 'string' || !model.trim()) {
    throw new LmStudioRequestError(
      400,
      'Select an LM Studio model before sending',
      'lm_studio_model_missing'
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
  const response = await fetchLmStudio(
    `${normalized}/chat/completions`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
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
    STREAM_TIMEOUT
  )
  if (!response.ok) {
    throw new LmStudioRequestError(
      response.status,
      await readErrorMessage(response),
      'lm_studio_chat_failed'
    )
  }
  return readStream(response, signal)
}
