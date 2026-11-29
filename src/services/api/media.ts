import { create } from 'zustand'
import { API_ORIGIN, ApiError, request, streamMessage } from './client.js'
import {
  buildSingleVisualPrompt,
  fallbackVisualPrompts,
  parseImagePromptPlan,
  visualPromptPlannerSystem,
  type VisualMediaKind,
} from './imagePrompts.js'

export type MediaKind = 'image' | 'audio' | 'video'

export type MediaProvider = {
  id: string
  name: string
  kind: MediaKind
  baseUrl: string
  models: string[]
  imageSize: string
  audioFormat: 'mp3' | 'wav' | 'pcm'
  videoSize: string
  videoDuration: string
  videoFormat: 'mp4' | 'webm'
  voices: string[]
  defaultVoice: string
  configured: boolean
}

export type MediaProviderInput = {
  id?: string
  name: string
  kind: MediaKind
  baseUrl: string
  models: string[]
  apiKey?: string
  imageSize?: string
  audioFormat?: 'mp3' | 'wav' | 'pcm'
  videoSize?: string
  videoDuration?: string
  videoFormat?: 'mp4' | 'webm'
  voices?: string[]
  defaultVoice?: string
}

const PROVIDERS_URL = `${API_ORIGIN}/media/providers`
const GENERATE_URL = `${API_ORIGIN}/media/generate`
const VISUAL_PROMPT_PLAN_TIMEOUT = 20_000

const isProvider = (value: unknown): value is MediaProvider =>
  typeof value === 'object' &&
  value !== null &&
  'id' in value &&
  typeof value.id === 'string' &&
  'name' in value &&
  typeof value.name === 'string' &&
  'kind' in value &&
  (value.kind === 'image' || value.kind === 'audio' || value.kind === 'video') &&
  'baseUrl' in value &&
  typeof value.baseUrl === 'string' &&
  'models' in value &&
  Array.isArray(value.models) &&
  value.models.every((model) => typeof model === 'string') &&
  'imageSize' in value &&
  typeof value.imageSize === 'string' &&
  'audioFormat' in value &&
  ['mp3', 'wav', 'pcm'].includes(value.audioFormat as string) &&
  'videoSize' in value &&
  typeof value.videoSize === 'string' &&
  'videoDuration' in value &&
  typeof value.videoDuration === 'string' &&
  'videoFormat' in value &&
  (value.videoFormat === 'mp4' || value.videoFormat === 'webm') &&
  'voices' in value &&
  Array.isArray(value.voices) &&
  value.voices.every((voice) => typeof voice === 'string') &&
  'defaultVoice' in value &&
  typeof value.defaultVoice === 'string' &&
  'configured' in value &&
  typeof value.configured === 'boolean'

export const mediaFileExtension = (media: {
  kind: 'image' | 'audio' | 'video'
  mimeType: string
}) => {
  const type = media.mimeType.toLowerCase()
  if (type.includes('png')) {
    return 'png'
  }
  if (type.includes('jpeg') || type.includes('jpg')) {
    return 'jpg'
  }
  if (type.includes('gif')) {
    return 'gif'
  }
  if (type.includes('webp')) {
    return 'webp'
  }
  if (type.includes('wav')) {
    return 'wav'
  }
  if (type.includes('pcm')) {
    return 'pcm'
  }
  if (type.includes('ogg')) {
    return media.kind === 'video' ? 'ogv' : 'ogg'
  }
  if (type.includes('mp4')) {
    return media.kind === 'audio' ? 'm4a' : 'mp4'
  }
  if (type.includes('webm')) {
    return 'webm'
  }
  if (type.includes('quicktime')) {
    return 'mov'
  }
  return media.kind === 'image' ? 'png' : media.kind === 'video' ? 'mp4' : 'mp3'
}

export const listMediaProviders = async (): Promise<MediaProvider[]> => {
  const response = await request(PROVIDERS_URL, { method: 'GET' })
  const body: unknown = await response.json().catch(() => null)
  if (
    typeof body !== 'object' ||
    body === null ||
    !('providers' in body) ||
    !Array.isArray(body.providers)
  ) {
    throw new ApiError('protocol', 'Invalid media provider response')
  }
  return body.providers.filter(isProvider)
}

export const saveMediaProvider = async (input: MediaProviderInput): Promise<MediaProvider> => {
  const response = await request(PROVIDERS_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  })
  const body: unknown = await response.json().catch(() => null)
  if (
    typeof body !== 'object' ||
    body === null ||
    !('provider' in body) ||
    !isProvider(body.provider)
  ) {
    throw new ApiError('protocol', 'Invalid media provider response')
  }
  return body.provider
}

export const deleteMediaProvider = async (id: string): Promise<void> => {
  await request(`${PROVIDERS_URL}/${encodeURIComponent(id)}`, { method: 'DELETE' })
}

export const generateMedia = async (
  input: {
    providerId: string
    model: string
    kind: MediaKind
    prompt: string
    size?: string
    voice?: string
  },
  signal: AbortSignal
): Promise<{ blob: Blob; providerName: string; model: string }> => {
  const response = await request(GENERATE_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: input.kind === 'image' ? 'image/*' : input.kind === 'video' ? 'video/*' : 'audio/*',
    },
    body: JSON.stringify(input),
    signal,
  })
  const blob = await response.blob()
  if (!blob.size) {
    throw new ApiError('protocol', 'Media provider returned an empty file')
  }
  return {
    blob,
    providerName: decodeURIComponent(response.headers.get('X-Media-Provider') ?? ''),
    model: decodeURIComponent(response.headers.get('X-Media-Model') ?? input.model),
  }
}

const planVisualPrompts = async (
  prompt: string,
  count: number,
  signal: AbortSignal,
  kind: VisualMediaKind
): Promise<string[]> => {
  if (count <= 1) {
    return [buildSingleVisualPrompt(prompt, 0, count, kind)]
  }

  signal.throwIfAborted()
  const planner = new AbortController()
  const abortPlanner = () => planner.abort(signal.reason)
  signal.addEventListener('abort', abortPlanner, { once: true })
  const timeout = setTimeout(() => planner.abort(), VISUAL_PROMPT_PLAN_TIMEOUT)

  try {
    let text = ''
    for await (const event of streamMessage(
      {
        model: 'deepseek-flash',
        system: visualPromptPlannerSystem(count, kind),
        messages: [{ role: 'user', content: prompt }],
        thinking: { type: 'disabled' },
        tools: [],
        safety_check: { level: 'high' },
      },
      planner.signal
    )) {
      if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
        text += event.delta.text
      }
    }
    const planned = parseImagePromptPlan(text, count)
    return planned
      ? planned.map((item, index) => buildSingleVisualPrompt(item, index, count, kind))
      : fallbackVisualPrompts(prompt, count, kind)
  } catch (error) {
    if (signal.aborted) {
      throw signal.reason ?? error
    }
    return fallbackVisualPrompts(prompt, count, kind)
  } finally {
    clearTimeout(timeout)
    signal.removeEventListener('abort', abortPlanner)
  }
}

/** 多图时先拆成单图提示词；规划失败或超时则退回带单图约束的原始提示词。 */
export const planImagePrompts = (prompt: string, count: number, signal: AbortSignal) =>
  planVisualPrompts(prompt, count, signal, 'image')

/** 多视频时先拆成独立视频提示词，避免把多个结果合成一个视频或分镜图。 */
export const planVideoPrompts = (prompt: string, count: number, signal: AbortSignal) =>
  planVisualPrompts(prompt, count, signal, 'video')

type MediaProviderState = {
  providers: MediaProvider[]
  loaded: boolean
  loading: boolean
}

export const useMediaProviders = create<MediaProviderState>(() => ({
  providers: [],
  loaded: false,
  loading: false,
}))

export const loadMediaProviders = async () => {
  if (useMediaProviders.getState().loading) {
    return useMediaProviders.getState().providers
  }
  useMediaProviders.setState({ loading: true })
  try {
    const providers = await listMediaProviders()
    useMediaProviders.setState({ providers, loaded: true, loading: false })
    return providers
  } catch (error) {
    useMediaProviders.setState({ loading: false })
    throw error
  }
}

export const storeMediaProvider = async (input: MediaProviderInput) => {
  const provider = await saveMediaProvider(input)
  useMediaProviders.setState((state) => ({
    providers: state.providers.some((item) => item.id === provider.id)
      ? state.providers.map((item) => (item.id === provider.id ? provider : item))
      : [...state.providers, provider],
    loaded: true,
  }))
  return provider
}

export const removeMediaProvider = async (id: string) => {
  await deleteMediaProvider(id)
  useMediaProviders.setState((state) => ({
    providers: state.providers.filter((provider) => provider.id !== id),
    loaded: true,
  }))
}
