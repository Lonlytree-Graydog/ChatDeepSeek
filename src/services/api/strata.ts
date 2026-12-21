import { create } from 'zustand'
import { API_ORIGIN, ApiError, request } from './client.js'
import { readServerSentEvents } from './sse.js'

const CONFIG_URL = `${API_ORIGIN}/chat/strata/config`
const MODELS_URL = `${API_ORIGIN}/chat/strata/models`
const CHAT_URL = `${API_ORIGIN}/chat/strata/chat`

export const DEFAULT_STRATA_BASE_URL = 'http://127.0.0.1:8080/v1'
export const DEFAULT_STRATA_CONTEXT_WINDOW = 8192
export const MAX_STRATA_MODELS = 32

export type StrataModelProfile = {
  model: string
  contextWindow: number
  supportsImages: boolean
}

export type StrataConfig = StrataModelProfile & {
  baseUrl: string
  models: StrataModelProfile[]
  configured: boolean
  apiKeyConfigured: boolean
}

export type StrataConfigInput = Pick<
  StrataConfig,
  'baseUrl' | 'model' | 'contextWindow' | 'supportsImages' | 'models'
> & {
  apiKey?: string
  clearApiKey?: boolean
}

const DEFAULT_CONFIG: StrataConfig = {
  baseUrl: DEFAULT_STRATA_BASE_URL,
  model: '',
  contextWindow: DEFAULT_STRATA_CONTEXT_WINDOW,
  supportsImages: false,
  models: [],
  configured: false,
  apiKeyConfigured: false,
}

const readModelProfile = (value: unknown): StrataModelProfile | null => {
  if (
    typeof value !== 'object' ||
    value === null ||
    !('model' in value) ||
    typeof value.model !== 'string' ||
    !('contextWindow' in value) ||
    !Number.isSafeInteger(value.contextWindow) ||
    !('supportsImages' in value) ||
    typeof value.supportsImages !== 'boolean'
  ) {
    return null
  }
  return {
    model: value.model,
    contextWindow: value.contextWindow as number,
    supportsImages: value.supportsImages,
  }
}

const readConfig = (value: unknown): StrataConfig => {
  if (
    typeof value !== 'object' ||
    value === null ||
    !('baseUrl' in value) ||
    typeof value.baseUrl !== 'string' ||
    !('model' in value) ||
    typeof value.model !== 'string' ||
    !('contextWindow' in value) ||
    !Number.isSafeInteger(value.contextWindow) ||
    !('supportsImages' in value) ||
    typeof value.supportsImages !== 'boolean' ||
    !('models' in value) ||
    !Array.isArray(value.models) ||
    !('configured' in value) ||
    typeof value.configured !== 'boolean' ||
    !('apiKeyConfigured' in value) ||
    typeof value.apiKeyConfigured !== 'boolean'
  ) {
    throw new ApiError('protocol', 'Invalid Strata settings')
  }
  const models: StrataModelProfile[] = []
  const seenModels = new Set<string>()
  for (const item of value.models) {
    const profile = readModelProfile(item)
    if (
      !profile ||
      !profile.model.trim() ||
      profile.model.length > 300 ||
      profile.contextWindow < 1024 ||
      profile.contextWindow > 2_000_000 ||
      seenModels.has(profile.model) ||
      models.length >= MAX_STRATA_MODELS
    ) {
      throw new ApiError('protocol', 'Invalid Strata settings')
    }
    seenModels.add(profile.model)
    models.push(profile)
  }
  return {
    baseUrl: value.baseUrl,
    model: value.model,
    contextWindow: value.contextWindow as number,
    supportsImages: value.supportsImages,
    models,
    configured: value.configured,
    apiKeyConfigured: value.apiKeyConfigured,
  }
}

export const getStrataModelProfile = (config: StrataConfig, model: string) =>
  config.models.find((profile) => profile.model === model)

export const getStrataConfig = async (signal?: AbortSignal): Promise<StrataConfig> => {
  const response = await request(CONFIG_URL, { signal })
  return readConfig(await response.json().catch(() => null))
}

export const saveStrataConfig = async (
  input: StrataConfigInput,
  signal?: AbortSignal
): Promise<StrataConfig> => {
  const response = await request(CONFIG_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
    signal,
  })
  return readConfig(await response.json().catch(() => null))
}

export const listStrataModels = async (
  input: { baseUrl: string; apiKey?: string },
  signal?: AbortSignal
): Promise<{ models: StrataModelProfile[] }> => {
  const response = await request(MODELS_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
    signal,
  })
  const body: unknown = await response.json().catch(() => null)
  if (
    typeof body !== 'object' ||
    body === null ||
    !('models' in body) ||
    !Array.isArray(body.models)
  ) {
    throw new ApiError('protocol', 'Invalid Strata model list')
  }
  const models: StrataModelProfile[] = []
  const seen = new Set<string>()
  for (const item of body.models) {
    const profile = readModelProfile(item)
    if (
      !profile ||
      !profile.model.trim() ||
      profile.model.length > 300 ||
      profile.contextWindow < 1024 ||
      profile.contextWindow > 2_000_000 ||
      seen.has(profile.model) ||
      models.length >= MAX_STRATA_MODELS
    ) {
      throw new ApiError('protocol', 'Invalid Strata model list')
    }
    seen.add(profile.model)
    models.push(profile)
  }
  return { models }
}

export type StrataChatMessage = {
  role: 'system' | 'user' | 'assistant'
  content: string
  images?: StrataImageInput[]
}

export type StrataImageInput = {
  name: string
  mimeType: 'image/png' | 'image/jpeg'
  dataBase64: string
}

export type StrataUsage = {
  promptTokens: number
  completionTokens: number
  cachedTokens: number
}

export type StrataStreamEvent =
  | { type: 'delta'; text: string }
  | { type: 'thinking'; text: string }
  | { type: 'finish'; reason: 'stop' | 'length' | 'content_filter' | 'unsupported_tool_call' }
  | ({ type: 'usage' } & StrataUsage)

const readEvent = (eventName: string, data: string): StrataStreamEvent | null => {
  let value: unknown
  try {
    value = JSON.parse(data)
  } catch {
    throw new ApiError('protocol', 'Strata returned an invalid stream event')
  }
  if (eventName === 'error') {
    const message =
      typeof value === 'object' &&
      value !== null &&
      'message' in value &&
      typeof value.message === 'string'
        ? value.message
        : 'Strata stream failed'
    throw new ApiError('stream', message)
  }
  if (
    eventName === 'delta' &&
    typeof value === 'object' &&
    value !== null &&
    'text' in value &&
    typeof value.text === 'string' &&
    value.text
  ) {
    return { type: 'delta', text: value.text }
  }
  if (
    eventName === 'thinking' &&
    typeof value === 'object' &&
    value !== null &&
    'text' in value &&
    typeof value.text === 'string' &&
    value.text
  ) {
    return { type: 'thinking', text: value.text }
  }
  if (
    eventName === 'finish' &&
    typeof value === 'object' &&
    value !== null &&
    'reason' in value &&
    ['stop', 'length', 'content_filter', 'unsupported_tool_call'].includes(value.reason as string)
  ) {
    return {
      type: 'finish',
      reason: value.reason as Extract<StrataStreamEvent, { type: 'finish' }>['reason'],
    }
  }
  if (
    eventName === 'usage' &&
    typeof value === 'object' &&
    value !== null &&
    'promptTokens' in value &&
    typeof value.promptTokens === 'number' &&
    'completionTokens' in value &&
    typeof value.completionTokens === 'number' &&
    'cachedTokens' in value &&
    typeof value.cachedTokens === 'number'
  ) {
    return {
      type: 'usage',
      promptTokens: value.promptTokens,
      completionTokens: value.completionTokens,
      cachedTokens: value.cachedTokens,
    }
  }
  return null
}

export async function* streamStrataChat(
  input: {
    model: string
    messages: StrataChatMessage[]
    maxTokens?: number
    reasoningEffort?: 'none' | 'minimal' | 'low' | 'medium' | 'high'
  },
  signal: AbortSignal
): AsyncGenerator<StrataStreamEvent> {
  const response = await request(CHAT_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
    },
    body: JSON.stringify(input),
    signal,
  })
  const contentType = response.headers.get('Content-Type') ?? ''
  if (!response.body || !contentType.includes('text/event-stream')) {
    throw new ApiError('protocol', 'Strata did not return a streaming response')
  }
  for await (const { event, data } of readServerSentEvents(response.body, signal)) {
    const parsed = readEvent(event, data)
    if (parsed) {
      yield parsed
      if (parsed.type === 'finish') {
        return
      }
    }
  }
  throw new ApiError('interrupted', 'Strata stream ended before the response was complete')
}

type StrataConfigState = {
  config: StrataConfig
  loaded: boolean
  loading: boolean
  connection: 'checking' | 'connected' | 'disconnected'
}

export const useStrataConfig = create<StrataConfigState>(() => ({
  config: DEFAULT_CONFIG,
  loaded: false,
  loading: false,
  connection: 'disconnected',
}))

let configRequest: Promise<StrataConfig> | null = null
let connectionRequest: {
  key: string
  controller: AbortController
  promise: Promise<boolean>
} | null = null

export const loadStrataConfig = async () => {
  if (configRequest) {
    return configRequest
  }
  useStrataConfig.setState({ loading: true })
  configRequest = getStrataConfig()
    .then((config) => {
      useStrataConfig.setState({
        config,
        loaded: true,
        loading: false,
        connection: config.configured ? 'checking' : 'disconnected',
      })
      return config
    })
    .catch((error) => {
      useStrataConfig.setState({ loading: false })
      throw error
    })
    .finally(() => {
      configRequest = null
    })
  return configRequest
}

export const storeStrataConfig = async (input: StrataConfigInput) => {
  const config = await saveStrataConfig(input)
  useStrataConfig.setState({
    config,
    loaded: true,
    loading: false,
    connection: config.configured ? 'checking' : 'disconnected',
  })
  return config
}

export const checkStrataConnection = async (
  config = useStrataConfig.getState().config
): Promise<boolean> => {
  if (!config.configured) {
    connectionRequest?.controller.abort()
    connectionRequest = null
    useStrataConfig.setState({ connection: 'disconnected' })
    return false
  }
  const key = `${config.baseUrl}|${config.apiKeyConfigured}`
  if (connectionRequest?.key === key) {
    return connectionRequest.promise
  }
  connectionRequest?.controller.abort()
  const controller = new AbortController()
  useStrataConfig.setState({ connection: 'checking' })
  const requestState = {
    key,
    controller,
    promise: Promise.resolve(false),
  }
  requestState.promise = listStrataModels({ baseUrl: config.baseUrl }, controller.signal)
    .then(() => {
      if (connectionRequest !== requestState) {
        return false
      }
      useStrataConfig.setState({ connection: 'connected' })
      return true
    })
    .catch(() => {
      if (connectionRequest !== requestState) {
        return false
      }
      useStrataConfig.setState({ connection: 'disconnected' })
      return false
    })
    .finally(() => {
      if (connectionRequest === requestState) {
        connectionRequest = null
      }
    })
  connectionRequest = requestState
  return requestState.promise
}
