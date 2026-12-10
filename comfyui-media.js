import { randomUUID } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'

const COMFYUI_PATH = '/api/media/comfyui'
const COMFYUI_WORKFLOWS_PATH = `${COMFYUI_PATH}/workflows`
const COMFYUI_GENERATE_PATH = `${COMFYUI_PATH}/generate`
const COMFYUI_STATUS_PATH = `${COMFYUI_PATH}/status`
const DEFAULT_BASE_URL = 'http://127.0.0.1:8188'
const MAX_JSON_BODY = 4 * 1024 * 1024
const MAX_RESPONSE_JSON_BYTES = 2 * 1024 * 1024
const MAX_IMAGE_BYTES = 64 * 1024 * 1024
const MAX_PROMPT_LENGTH = 20_000
const MAX_WORKFLOWS = 50
const GENERATION_TIMEOUT = 10 * 60_000
const POLL_INTERVAL = 1_000
const CONNECTION_TIMEOUT = 5_000

class ComfyUIRequestError extends Error {
  constructor(status, message, code = 'comfyui_error') {
    super(message)
    this.status = status
    this.code = code
  }
}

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
      throw new ComfyUIRequestError(413, 'Request body is too large', 'request_too_large')
    }
    chunks.push(chunk)
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw new ComfyUIRequestError(400, 'Invalid JSON body', 'invalid_request')
  }
}

const readLimitedBody = async (stream, limit) => {
  if (!stream) {
    return Buffer.alloc(0)
  }
  const chunks = []
  let size = 0
  for await (const chunk of stream) {
    size += chunk.length
    if (size > limit) {
      throw new ComfyUIRequestError(502, 'ComfyUI response is too large', 'response_too_large')
    }
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}

const readJsonResponse = async (response) => {
  const bytes = await readLimitedBody(response.body, MAX_RESPONSE_JSON_BYTES)
  try {
    return JSON.parse(bytes.toString('utf8'))
  } catch {
    throw new ComfyUIRequestError(
      502,
      'ComfyUI returned an invalid JSON response',
      'invalid_comfyui_response'
    )
  }
}

const normalizeBaseUrl = (value) => {
  if (typeof value !== 'string' || !value.trim()) {
    throw new ComfyUIRequestError(400, 'ComfyUI URL is required', 'invalid_comfyui_url')
  }
  let url
  try {
    url = new URL(value.trim())
  } catch {
    throw new ComfyUIRequestError(400, 'ComfyUI URL is invalid', 'invalid_comfyui_url')
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new ComfyUIRequestError(400, 'ComfyUI URL must use HTTP or HTTPS', 'invalid_comfyui_url')
  }
  if (url.username || url.password) {
    throw new ComfyUIRequestError(
      400,
      'ComfyUI URL must not contain credentials',
      'invalid_comfyui_url'
    )
  }
  url.search = ''
  url.hash = ''
  return url.toString().replace(/\/+$/, '')
}

const isRecord = (value) => typeof value === 'object' && value !== null && !Array.isArray(value)

const isWorkflowGraph = (value) => {
  if (!isRecord(value) || Object.keys(value).length === 0) {
    return false
  }
  return Object.values(value).every(
    (node) =>
      isRecord(node) &&
      typeof node.class_type === 'string' &&
      node.class_type.trim() &&
      isRecord(node.inputs)
  )
}

const publicWorkflow = (workflow) => ({
  id: workflow.id,
  name: workflow.name,
  createdAt: workflow.createdAt,
})

const endpoint = (baseUrl, route) => `${baseUrl.replace(/\/+$/, '')}/${route}`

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

const errorMessage = async (response) => {
  const text = await response.text().catch(() => '')
  try {
    const body = JSON.parse(text)
    if (typeof body?.error?.message === 'string') {
      return body.error.message
    }
    if (typeof body?.error === 'string') {
      return body.error
    }
    if (typeof body?.message === 'string') {
      return body.message
    }
  } catch {
    // Preserve the response text below.
  }
  return text || response.statusText || 'ComfyUI request failed'
}

const hasStructuredValue = (value) => {
  if (Array.isArray(value)) {
    return value.length > 0
  }
  if (isRecord(value)) {
    return Object.keys(value).length > 0
  }
  if (typeof value === 'string') {
    return value.trim().length > 0
  }
  return Boolean(value)
}

const errorText = (value) => {
  if (typeof value === 'string') {
    return value.trim()
  }
  if (Array.isArray(value)) {
    return value.map(errorText).filter(Boolean).join('; ')
  }
  if (!isRecord(value)) {
    return ''
  }
  const parts = []
  const message = typeof value.message === 'string' ? value.message.trim() : ''
  if (message) {
    parts.push(message)
  }
  if (
    typeof value.details === 'string' &&
    value.details.trim() &&
    value.details.trim() !== message
  ) {
    parts.push(value.details.trim())
  }
  if (Array.isArray(value.errors)) {
    const nested = errorText(value.errors)
    if (nested) {
      parts.push(nested)
    }
  }
  return parts.join(': ')
}

const workflowValidationMessage = (payload) => {
  const details = []
  const topLevel = errorText(payload?.error)
  if (topLevel) {
    details.push(topLevel)
  }
  if (isRecord(payload?.node_errors)) {
    for (const [nodeId, value] of Object.entries(payload.node_errors)) {
      const message = errorText(value?.errors ?? value) || 'invalid node'
      details.push(`node ${nodeId}: ${message}`)
    }
  }
  return details.join('; ') || 'ComfyUI rejected the workflow'
}

const checkConnection = async (baseUrl) => {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), CONNECTION_TIMEOUT)
  try {
    const response = await fetch(endpoint(baseUrl, 'system_stats'), {
      signal: controller.signal,
    })
    if (!response.ok) {
      return {
        connected: false,
        error: `ComfyUI connection check returned HTTP ${response.status}`,
      }
    }
    const stats = await readJsonResponse(response)
    if (!isRecord(stats?.system) || !Array.isArray(stats?.devices)) {
      return {
        connected: false,
        error: 'The configured address did not return ComfyUI system statistics',
      }
    }
    return { connected: true }
  } catch (error) {
    if (controller.signal.aborted) {
      return {
        connected: false,
        error: 'ComfyUI did not respond before the connection check timed out',
      }
    }
    return {
      connected: false,
      error: error instanceof Error ? error.message : 'Unable to reach ComfyUI',
    }
  } finally {
    clearTimeout(timeout)
  }
}

const executionMessage = (entry) => {
  const messages = Array.isArray(entry?.status?.messages) ? entry.status.messages : []
  for (const message of messages) {
    if (
      Array.isArray(message) &&
      message[0] === 'execution_error' &&
      isRecord(message[1]) &&
      typeof message[1].exception_message === 'string'
    ) {
      return message[1].exception_message
    }
  }
  return 'ComfyUI workflow execution failed'
}

const firstOutputImage = (outputs) => {
  if (!isRecord(outputs)) {
    return null
  }
  for (const nodeOutput of Object.values(outputs)) {
    if (!isRecord(nodeOutput) || !Array.isArray(nodeOutput.images)) {
      continue
    }
    for (const image of nodeOutput.images) {
      if (isRecord(image) && typeof image.filename === 'string' && image.filename.trim()) {
        return {
          filename: image.filename,
          subfolder: typeof image.subfolder === 'string' ? image.subfolder : '',
          type: typeof image.type === 'string' && image.type ? image.type : 'output',
        }
      }
    }
  }
  return null
}

const replaceValue = (value, replacements) => {
  if (typeof value === 'string') {
    return Object.entries(replacements).reduce(
      (result, [token, replacement]) => result.replaceAll(token, replacement),
      value
    )
  }
  if (Array.isArray(value)) {
    return value.map((item) => replaceValue(item, replacements))
  }
  if (isRecord(value)) {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, replaceValue(item, replacements)])
    )
  }
  return value
}

const containsToken = (workflow, token) => JSON.stringify(workflow).includes(token)

const promptCandidates = (workflow) =>
  Object.entries(workflow)
    .filter(
      ([, node]) =>
        isRecord(node) &&
        isRecord(node.inputs) &&
        typeof node.inputs.text === 'string' &&
        /(?:clip|text|prompt|encode)/i.test(node.class_type)
    )
    .map(([nodeId, node]) => ({
      nodeId,
      node,
      title: typeof node._meta?.title === 'string' ? node._meta.title.toLocaleLowerCase() : '',
    }))

const injectPrompt = (workflow, prompt) => {
  if (containsToken(workflow, '{{prompt}}') || containsToken(workflow, '{{positive_prompt}}')) {
    return replaceValue(workflow, {
      '{{prompt}}': prompt,
      '{{positive_prompt}}': prompt,
    })
  }
  const candidates = promptCandidates(workflow)
  const positive = candidates.find(
    ({ title }) => !title.includes('negative') && /(?:positive|prompt)/.test(title)
  )
  const fallback = candidates.find(({ title }) => !title.includes('negative'))
  const selected = positive ?? fallback
  if (!selected) {
    throw new ComfyUIRequestError(
      400,
      'Workflow has no prompt input. Add {{prompt}} to a text input or use a CLIPTextEncode node.',
      'comfyui_prompt_missing'
    )
  }
  selected.node.inputs.text = prompt
  return workflow
}

const sizeTargets = (workflow) =>
  Object.values(workflow).filter(
    (node) =>
      isRecord(node) &&
      isRecord(node.inputs) &&
      typeof node.inputs.width === 'number' &&
      typeof node.inputs.height === 'number'
  )

const injectSize = (workflow, width, height) => {
  if (containsToken(workflow, '{{width}}') || containsToken(workflow, '{{height}}')) {
    return replaceValue(workflow, {
      '{{width}}': String(width),
      '{{height}}': String(height),
    })
  }
  const targets = sizeTargets(workflow)
  const preferred =
    targets.find(({ class_type }) =>
      /(?:empty.*(?:latent|image)|latent.*image|resolution)/i.test(class_type)
    ) ?? targets[0]
  if (preferred) {
    preferred.inputs.width = width
    preferred.inputs.height = height
  }
  return workflow
}

const randomSeed = () => Math.floor(Math.random() * 2_147_483_647)

const injectSeed = (workflow) => {
  const seed = randomSeed()
  if (containsToken(workflow, '{{seed}}')) {
    return replaceValue(workflow, { '{{seed}}': String(seed) })
  }
  for (const node of Object.values(workflow)) {
    if (isRecord(node) && isRecord(node.inputs) && typeof node.inputs.seed === 'number') {
      node.inputs.seed = seed
    }
  }
  return workflow
}

const parseSize = (value) => {
  if (value === undefined || value === null || value === '') {
    return null
  }
  if (typeof value !== 'string') {
    throw new ComfyUIRequestError(400, 'Invalid image size', 'invalid_size')
  }
  const match = /^(\d+)x(\d+)$/i.exec(value.trim())
  const width = Number(match?.[1])
  const height = Number(match?.[2])
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < 16 ||
    width > 16_384 ||
    height < 16 ||
    height > 16_384
  ) {
    throw new ComfyUIRequestError(400, 'Invalid image size', 'invalid_size')
  }
  return { width, height }
}

const prepareWorkflow = (storedWorkflow, prompt, size) => {
  let workflow = structuredClone(storedWorkflow)
  workflow = injectPrompt(workflow, prompt)
  if (size) {
    workflow = injectSize(workflow, size.width, size.height)
  }
  return injectSeed(workflow)
}

const cancelJob = async (baseUrl, promptId) => {
  const requests = [
    fetch(endpoint(baseUrl, 'interrupt'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt_id: promptId }),
    }),
    fetch(endpoint(baseUrl, 'queue'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ delete: [promptId] }),
    }),
  ]
  await Promise.allSettled(requests)
}

export const createComfyUIMediaAdapter = ({ dataDir }) => {
  const configFile = path.join(dataDir, 'comfyui.json')

  const readConfig = async () => {
    let stored
    try {
      stored = JSON.parse(await readFile(configFile, 'utf8'))
    } catch {
      stored = null
    }
    let baseUrl = DEFAULT_BASE_URL
    if (typeof stored?.baseUrl === 'string') {
      try {
        baseUrl = normalizeBaseUrl(stored.baseUrl)
      } catch {
        baseUrl = DEFAULT_BASE_URL
      }
    }
    const workflows = Array.isArray(stored?.workflows)
      ? stored.workflows.filter(
          (workflow) =>
            isRecord(workflow) &&
            typeof workflow.id === 'string' &&
            typeof workflow.name === 'string' &&
            Number.isFinite(workflow.createdAt) &&
            isWorkflowGraph(workflow.workflow)
        )
      : []
    return { baseUrl, workflows }
  }

  const writeConfig = async (config) => {
    await mkdir(dataDir, { recursive: true })
    await writeFile(configFile, `${JSON.stringify(config, null, 2)}\n`, {
      encoding: 'utf8',
      mode: 0o600,
    })
  }

  const publicConfig = (config) => ({
    baseUrl: config.baseUrl,
    configured: config.workflows.length > 0,
    onlyTextToImage: true,
    workflows: config.workflows.map(publicWorkflow),
  })

  const fetchImage = async (baseUrl, image, signal) => {
    const viewUrl = new URL(endpoint(baseUrl, 'view'))
    viewUrl.searchParams.set('filename', image.filename)
    viewUrl.searchParams.set('subfolder', image.subfolder)
    viewUrl.searchParams.set('type', image.type)
    const response = await fetch(viewUrl, { signal })
    if (!response.ok) {
      throw new ComfyUIRequestError(502, await errorMessage(response), 'comfyui_image_error')
    }
    const bytes = await readLimitedBody(response.body, MAX_IMAGE_BYTES)
    if (bytes.length === 0) {
      throw new ComfyUIRequestError(
        502,
        'ComfyUI workflow completed without image data',
        'invalid_comfyui_response'
      )
    }
    return {
      bytes,
      contentType: imageMime(bytes, response.headers.get('content-type') || ''),
    }
  }

  const generate = async (request, response) => {
    let body
    try {
      body = await readJsonBody(request)
    } catch (error) {
      if (error instanceof ComfyUIRequestError) {
        sendError(response, error.status, error.message, error.code)
      } else {
        sendError(response, 400, 'Invalid JSON body', 'invalid_request')
      }
      return
    }

    const workflowId = typeof body.workflowId === 'string' ? body.workflowId.trim() : ''
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : ''
    const config = await readConfig()
    const workflow = config.workflows.find((item) => item.id === workflowId)
    if (!workflow) {
      sendError(response, 400, 'Select a valid ComfyUI workflow', 'comfyui_workflow_missing')
      return
    }
    if (!prompt || prompt.length > MAX_PROMPT_LENGTH) {
      sendError(
        response,
        400,
        `Prompt is required and must be under ${MAX_PROMPT_LENGTH} characters`,
        'invalid_prompt'
      )
      return
    }

    let size
    try {
      size = parseSize(body.size)
    } catch (error) {
      if (error instanceof ComfyUIRequestError) {
        sendError(response, error.status, error.message, error.code)
      }
      return
    }

    let graph
    try {
      graph = prepareWorkflow(workflow.workflow, prompt, size)
    } catch (error) {
      if (error instanceof ComfyUIRequestError) {
        sendError(response, error.status, error.message, error.code)
      } else {
        sendError(response, 500, 'Unable to prepare the ComfyUI workflow', 'comfyui_workflow_error')
      }
      return
    }

    const controller = new AbortController()
    let clientClosed = false
    let timedOut = false
    let promptId = ''
    const abort = () => {
      clientClosed = true
      controller.abort()
    }
    const timeout = setTimeout(() => {
      timedOut = true
      controller.abort()
    }, GENERATION_TIMEOUT)
    request.once('aborted', abort)
    response.once('close', () => {
      if (!response.writableEnded) {
        abort()
      }
    })

    try {
      const clientId = randomUUID()
      promptId = randomUUID()
      const submit = await fetch(endpoint(config.baseUrl, 'prompt'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: graph,
          client_id: clientId,
          prompt_id: promptId,
        }),
        signal: controller.signal,
      })
      const submitted = await readJsonResponse(submit)
      if (
        !submit.ok ||
        hasStructuredValue(submitted?.error) ||
        hasStructuredValue(submitted?.node_errors)
      ) {
        throw new ComfyUIRequestError(
          submit.ok ? 400 : submit.status,
          workflowValidationMessage(submitted),
          'comfyui_workflow_rejected'
        )
      }
      const acceptedPromptId =
        typeof submitted?.prompt_id === 'string' ? submitted.prompt_id.trim() : ''
      if (!acceptedPromptId) {
        throw new ComfyUIRequestError(
          502,
          'ComfyUI accepted the request without returning a prompt ID',
          'invalid_comfyui_response'
        )
      }
      promptId = acceptedPromptId

      for (;;) {
        await wait(POLL_INTERVAL, controller.signal)
        const historyResponse = await fetch(
          endpoint(config.baseUrl, `history/${encodeURIComponent(promptId)}`),
          { signal: controller.signal }
        )
        if (!historyResponse.ok) {
          throw new ComfyUIRequestError(
            historyResponse.status,
            await errorMessage(historyResponse),
            'comfyui_history_error'
          )
        }
        const history = await readJsonResponse(historyResponse)
        const entry = history?.[promptId]
        if (!isRecord(entry)) {
          continue
        }
        if (entry.status?.status_str === 'error') {
          throw new ComfyUIRequestError(502, executionMessage(entry), 'comfyui_execution_error')
        }
        const image = firstOutputImage(entry.outputs)
        if (!image) {
          throw new ComfyUIRequestError(
            502,
            'ComfyUI workflow completed without an image output',
            'invalid_comfyui_response'
          )
        }
        const result = await fetchImage(config.baseUrl, image, controller.signal)
        response.writeHead(200, {
          'Content-Type': result.contentType,
          'Content-Length': result.bytes.length,
          'Cache-Control': 'no-store',
          'X-Media-Provider': encodeURIComponent('ComfyUI'),
          'X-Media-Model': encodeURIComponent(workflow.name),
        })
        response.end(result.bytes)
        return
      }
    } catch (error) {
      if (promptId && (clientClosed || timedOut)) {
        void cancelJob(config.baseUrl, promptId)
      }
      if (clientClosed || response.destroyed) {
        return
      }
      if (timedOut) {
        sendError(response, 504, 'ComfyUI generation timed out', 'comfyui_timeout')
      } else if (error instanceof ComfyUIRequestError) {
        sendError(response, error.status, error.message, error.code)
      } else {
        sendError(
          response,
          502,
          error instanceof Error ? error.message : 'Unable to reach ComfyUI',
          'comfyui_network_error'
        )
      }
    } finally {
      clearTimeout(timeout)
      request.removeListener('aborted', abort)
    }
  }

  const handle = async (request, response, url) => {
    try {
      if (url.pathname === COMFYUI_PATH) {
        const config = await readConfig()
        if (request.method === 'GET') {
          sendJson(response, 200, publicConfig(config))
          return
        }
        if (request.method === 'POST') {
          const body = await readJsonBody(request)
          const baseUrl = normalizeBaseUrl(body.baseUrl)
          const next = { ...config, baseUrl }
          await writeConfig(next)
          sendJson(response, 200, publicConfig(next))
          return
        }
        response.setHeader('Allow', 'GET, POST')
        sendError(response, 405, 'Method not allowed', 'method_not_allowed')
        return
      }

      if (url.pathname === COMFYUI_STATUS_PATH) {
        if (request.method !== 'GET') {
          response.setHeader('Allow', 'GET')
          sendError(response, 405, 'Method not allowed', 'method_not_allowed')
          return
        }
        const config = await readConfig()
        const status = await checkConnection(config.baseUrl)
        sendJson(response, 200, {
          ...status,
          baseUrl: config.baseUrl,
          checkedAt: Date.now(),
        })
        return
      }

      if (url.pathname === COMFYUI_WORKFLOWS_PATH && request.method === 'POST') {
        const body = await readJsonBody(request)
        const name = typeof body.name === 'string' ? body.name.trim() : ''
        if (!name || name.length > 120) {
          sendError(response, 400, 'Workflow name is required', 'invalid_workflow_name')
          return
        }
        if (!isWorkflowGraph(body.workflow)) {
          sendError(
            response,
            400,
            'Workflow must be a ComfyUI API-format JSON graph',
            'invalid_comfyui_workflow'
          )
          return
        }
        const config = await readConfig()
        const baseUrl =
          typeof body.baseUrl === 'string' && body.baseUrl.trim()
            ? normalizeBaseUrl(body.baseUrl)
            : config.baseUrl
        if (
          config.workflows.some(
            (workflow) => workflow.name.toLocaleLowerCase() === name.toLocaleLowerCase()
          )
        ) {
          sendError(response, 409, 'A workflow with this name already exists', 'workflow_exists')
          return
        }
        if (config.workflows.length >= MAX_WORKFLOWS) {
          sendError(response, 400, 'Too many ComfyUI workflows', 'workflow_limit')
          return
        }
        const workflow = {
          id: `workflow-${randomUUID()}`,
          name,
          createdAt: Date.now(),
          workflow: body.workflow,
        }
        const next = {
          baseUrl,
          workflows: [...config.workflows, workflow],
        }
        await writeConfig(next)
        sendJson(response, 200, {
          config: publicConfig(next),
          workflow: publicWorkflow(workflow),
        })
        return
      }

      if (url.pathname.startsWith(`${COMFYUI_WORKFLOWS_PATH}/`) && request.method === 'DELETE') {
        const workflowId = decodeURIComponent(url.pathname.slice(COMFYUI_WORKFLOWS_PATH.length + 1))
        const config = await readConfig()
        const workflows = config.workflows.filter((workflow) => workflow.id !== workflowId)
        if (workflows.length === config.workflows.length) {
          sendError(response, 404, 'ComfyUI workflow not found', 'workflow_not_found')
          return
        }
        const next = { ...config, workflows }
        await writeConfig(next)
        sendJson(response, 200, publicConfig(next))
        return
      }

      if (url.pathname === COMFYUI_GENERATE_PATH && request.method === 'POST') {
        await generate(request, response)
        return
      }

      sendError(response, 404, 'ComfyUI route not found', 'not_found')
    } catch (error) {
      if (!response.headersSent && !response.destroyed) {
        if (error instanceof ComfyUIRequestError) {
          sendError(response, error.status, error.message, error.code)
        } else {
          sendError(
            response,
            500,
            error instanceof Error ? error.message : 'ComfyUI adapter failed',
            'comfyui_adapter_error'
          )
        }
      }
    }
  }

  return { handle }
}
