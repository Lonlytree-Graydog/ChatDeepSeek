import { create } from 'zustand'
import { API_ORIGIN, ApiError, request } from './client.js'

export const COMFYUI_PROVIDER_ID = 'comfyui'
export const DEFAULT_COMFYUI_BASE_URL = 'http://127.0.0.1:8188'

export type ComfyUIWorkflow = {
  id: string
  name: string
  createdAt: number
}

export type ComfyUIConfig = {
  baseUrl: string
  configured: boolean
  onlyTextToImage: true
  workflows: ComfyUIWorkflow[]
}

export type ComfyUIConnectionStatus = 'idle' | 'checking' | 'connected' | 'disconnected'

type ComfyUIState = ComfyUIConfig & {
  loaded: boolean
  loading: boolean
  connectionStatus: ComfyUIConnectionStatus
  connectionError: string | null
  connectionCheckedAt: number | null
}

const COMFYUI_URL = `${API_ORIGIN}/media/comfyui`
const WORKFLOWS_URL = `${COMFYUI_URL}/workflows`
const GENERATE_URL = `${COMFYUI_URL}/generate`
const STATUS_URL = `${COMFYUI_URL}/status`

const isWorkflow = (value: unknown): value is ComfyUIWorkflow =>
  typeof value === 'object' &&
  value !== null &&
  'id' in value &&
  typeof value.id === 'string' &&
  'name' in value &&
  typeof value.name === 'string' &&
  'createdAt' in value &&
  typeof value.createdAt === 'number'

const isConfig = (value: unknown): value is ComfyUIConfig =>
  typeof value === 'object' &&
  value !== null &&
  'baseUrl' in value &&
  typeof value.baseUrl === 'string' &&
  'configured' in value &&
  typeof value.configured === 'boolean' &&
  'onlyTextToImage' in value &&
  value.onlyTextToImage === true &&
  'workflows' in value &&
  Array.isArray(value.workflows) &&
  value.workflows.every(isWorkflow)

const readConfig = async (response: Response): Promise<ComfyUIConfig> => {
  const body: unknown = await response.json().catch(() => null)
  if (!isConfig(body)) {
    throw new ApiError('protocol', 'Invalid ComfyUI configuration response')
  }
  return body
}

const isConnectionStatus = (
  value: unknown
): value is {
  connected: boolean
  baseUrl: string
  checkedAt: number
  error?: string
} =>
  typeof value === 'object' &&
  value !== null &&
  'connected' in value &&
  typeof value.connected === 'boolean' &&
  'baseUrl' in value &&
  typeof value.baseUrl === 'string' &&
  'checkedAt' in value &&
  typeof value.checkedAt === 'number' &&
  (!('error' in value) || typeof value.error === 'string')

export const useComfyUI = create<ComfyUIState>(() => ({
  baseUrl: DEFAULT_COMFYUI_BASE_URL,
  configured: false,
  onlyTextToImage: true,
  workflows: [],
  loaded: false,
  loading: false,
  connectionStatus: 'idle',
  connectionError: null,
  connectionCheckedAt: null,
}))

export const loadComfyUIConfig = async () => {
  if (useComfyUI.getState().loading) {
    return useComfyUI.getState()
  }
  useComfyUI.setState({ loading: true })
  try {
    const config = await readConfig(await request(COMFYUI_URL, { method: 'GET' }))
    useComfyUI.setState({ ...config, loaded: true, loading: false })
    return useComfyUI.getState()
  } catch (error) {
    useComfyUI.setState({ loading: false })
    throw error
  }
}

export const saveComfyUIBaseUrl = async (baseUrl: string) => {
  const config = await readConfig(
    await request(COMFYUI_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ baseUrl }),
    })
  )
  useComfyUI.setState({
    ...config,
    loaded: true,
    connectionStatus: 'idle',
    connectionError: null,
    connectionCheckedAt: null,
  })
  return config
}

export const importComfyUIWorkflow = async (
  name: string,
  workflow: Record<string, unknown>,
  baseUrl: string
) => {
  const response = await request(WORKFLOWS_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, workflow, baseUrl }),
  })
  const body: unknown = await response.json().catch(() => null)
  if (typeof body !== 'object' || body === null || !('config' in body) || !isConfig(body.config)) {
    throw new ApiError('protocol', 'Invalid ComfyUI workflow response')
  }
  useComfyUI.setState({
    ...body.config,
    loaded: true,
    connectionStatus: 'idle',
    connectionError: null,
    connectionCheckedAt: null,
  })
  return body.config
}

export const deleteComfyUIWorkflow = async (id: string) => {
  const config = await readConfig(
    await request(`${WORKFLOWS_URL}/${encodeURIComponent(id)}`, { method: 'DELETE' })
  )
  useComfyUI.setState({ ...config, loaded: true })
  return config
}

export const checkComfyUIConnection = async () => {
  if (useComfyUI.getState().connectionStatus === 'checking') {
    return
  }
  const requestedBaseUrl = useComfyUI.getState().baseUrl
  useComfyUI.setState({ connectionStatus: 'checking', connectionError: null })
  let checkedAt = Date.now()
  try {
    const response = await request(STATUS_URL, { method: 'GET' })
    const body: unknown = await response.json().catch(() => null)
    if (!isConnectionStatus(body)) {
      throw new ApiError('protocol', 'Invalid ComfyUI connection response')
    }
    if (useComfyUI.getState().baseUrl !== requestedBaseUrl || body.baseUrl !== requestedBaseUrl) {
      return
    }
    checkedAt = body.checkedAt
    useComfyUI.setState({
      connectionStatus: body.connected ? 'connected' : 'disconnected',
      connectionError: body.connected ? null : (body.error ?? null),
      connectionCheckedAt: checkedAt,
    })
  } catch (error) {
    if (useComfyUI.getState().baseUrl !== requestedBaseUrl) {
      return
    }
    useComfyUI.setState({
      connectionStatus: 'disconnected',
      connectionError: error instanceof Error ? error.message : String(error),
      connectionCheckedAt: checkedAt,
    })
  }
}

const headerValue = (value: string | null, fallback: string) => {
  if (!value) {
    return fallback
  }
  try {
    return decodeURIComponent(value)
  } catch {
    return fallback
  }
}

export const generateComfyUIImage = async (
  input: {
    workflowId: string
    prompt: string
    size?: string
  },
  signal: AbortSignal
): Promise<{ blob: Blob; providerName: string; model: string }> => {
  const response = await request(GENERATE_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'image/*',
    },
    body: JSON.stringify(input),
    signal,
  })
  const blob = await response.blob()
  if (!blob.size) {
    throw new ApiError('protocol', 'ComfyUI returned an empty image')
  }
  return {
    blob,
    providerName: headerValue(response.headers.get('X-Media-Provider'), 'ComfyUI'),
    model: headerValue(response.headers.get('X-Media-Model'), input.workflowId),
  }
}
