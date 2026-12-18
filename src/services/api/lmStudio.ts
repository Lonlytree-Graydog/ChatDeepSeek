import { create } from 'zustand'
import { API_ORIGIN, ApiError, request } from './client.js'
import { readServerSentEvents } from './sse.js'

const CONFIG_URL = `${API_ORIGIN}/chat/lm-studio/config`
const MODELS_URL = `${API_ORIGIN}/chat/lm-studio/models`
const CHAT_URL = `${API_ORIGIN}/chat/lm-studio/chat`

export const DEFAULT_LM_STUDIO_BASE_URL = 'http://127.0.0.1:1234/v1'
export const DEFAULT_LM_STUDIO_CONTEXT_WINDOW = 8192

export type LmStudioConfig = {
  baseUrl: string
  model: string
  contextWindow: number
  supportsImages: boolean
  configured: boolean
}

export type LmStudioConfigInput = Pick<
  LmStudioConfig,
  'baseUrl' | 'model' | 'contextWindow' | 'supportsImages'
>

const DEFAULT_CONFIG: LmStudioConfig = {
  baseUrl: DEFAULT_LM_STUDIO_BASE_URL,
  model: '',
  contextWindow: DEFAULT_LM_STUDIO_CONTEXT_WINDOW,
  supportsImages: false,
  configured: false,
}

const readConfig = (value: unknown): LmStudioConfig => {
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
    !('configured' in value) ||
    typeof value.configured !== 'boolean'
  ) {
    throw new ApiError('protocol', 'Invalid LM Studio settings')
  }
  return {
    baseUrl: value.baseUrl,
    model: value.model,
    contextWindow: value.contextWindow as number,
    supportsImages: value.supportsImages,
    configured: value.configured,
  }
}

export const getLmStudioConfig = async (signal?: AbortSignal): Promise<LmStudioConfig> => {
  const response = await request(CONFIG_URL, { signal })
  return readConfig(await response.json().catch(() => null))
}

export const saveLmStudioConfig = async (
  input: LmStudioConfigInput,
  signal?: AbortSignal
): Promise<LmStudioConfig> => {
  const response = await request(CONFIG_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
    signal,
  })
  return readConfig(await response.json().catch(() => null))
}

export const listLmStudioModels = async (
  baseUrl: string,
  signal?: AbortSignal
): Promise<{ models: string[]; visionModels: string[] }> => {
  const response = await request(MODELS_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ baseUrl }),
    signal,
  })
  const body: unknown = await response.json().catch(() => null)
  if (
    typeof body !== 'object' ||
    body === null ||
    !('models' in body) ||
    !Array.isArray(body.models) ||
    !body.models.every((model) => typeof model === 'string') ||
    ('visionModels' in body &&
      (!Array.isArray(body.visionModels) ||
        !body.visionModels.every((model) => typeof model === 'string')))
  ) {
    throw new ApiError('protocol', 'Invalid LM Studio model list')
  }
  return {
    models: body.models,
    visionModels: 'visionModels' in body ? (body.visionModels as string[]) : [],
  }
}

export type LmStudioChatMessage = {
  role: 'system' | 'user' | 'assistant'
  content: string
  images?: LmStudioImageInput[]
}

export type LmStudioImageInput = {
  name: string
  mimeType: 'image/png' | 'image/jpeg'
  dataBase64: string
}

export type LmStudioUsage = {
  promptTokens: number
  completionTokens: number
  cachedTokens: number
}

export type LmStudioStreamEvent =
  | { type: 'delta'; text: string }
  | { type: 'thinking'; text: string }
  | { type: 'finish'; reason: 'stop' | 'length' | 'content_filter' | 'unsupported_tool_call' }
  | ({ type: 'usage' } & LmStudioUsage)

const readEvent = (eventName: string, data: string): LmStudioStreamEvent | null => {
  let value: unknown
  try {
    value = JSON.parse(data)
  } catch {
    throw new ApiError('protocol', 'LM Studio returned an invalid stream event')
  }
  if (eventName === 'error') {
    const message =
      typeof value === 'object' &&
      value !== null &&
      'message' in value &&
      typeof value.message === 'string'
        ? value.message
        : 'LM Studio stream failed'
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
      reason: value.reason as Extract<LmStudioStreamEvent, { type: 'finish' }>['reason'],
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

export async function* streamLmStudioChat(
  input: {
    model: string
    messages: LmStudioChatMessage[]
    maxTokens?: number
    reasoningEffort?: 'none' | 'minimal' | 'low' | 'medium' | 'high'
  },
  signal: AbortSignal
): AsyncGenerator<LmStudioStreamEvent> {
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
    throw new ApiError('protocol', 'LM Studio did not return a streaming response')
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
  throw new ApiError('interrupted', 'LM Studio stream ended before the response was complete')
}

type LmStudioConfigState = {
  config: LmStudioConfig
  loaded: boolean
  loading: boolean
}

export const useLmStudioConfig = create<LmStudioConfigState>(() => ({
  config: DEFAULT_CONFIG,
  loaded: false,
  loading: false,
}))

let configRequest: Promise<LmStudioConfig> | null = null

export const loadLmStudioConfig = async () => {
  if (configRequest) {
    return configRequest
  }
  useLmStudioConfig.setState({ loading: true })
  configRequest = getLmStudioConfig()
    .then((config) => {
      useLmStudioConfig.setState({ config, loaded: true, loading: false })
      return config
    })
    .catch((error) => {
      useLmStudioConfig.setState({ loading: false })
      throw error
    })
    .finally(() => {
      configRequest = null
    })
  return configRequest
}

export const storeLmStudioConfig = async (input: LmStudioConfigInput) => {
  const config = await saveLmStudioConfig(input)
  useLmStudioConfig.setState({ config, loaded: true, loading: false })
  return config
}
