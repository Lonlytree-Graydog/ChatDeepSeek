import {
  listOpenAIModels,
  LocalOpenAIRequestError,
  normalizeLocalOpenAIBaseUrl,
  openLocalOpenAIChat,
} from './local-openai-chat.js'

const DEFAULT_LM_STUDIO_BASE_URL = 'http://127.0.0.1:1234/v1'
const REQUEST_TIMEOUT = 20_000
const MAX_MODELS_RESPONSE_BYTES = 2 * 1024 * 1024

export const LmStudioRequestError = LocalOpenAIRequestError
export const DEFAULT_LM_STUDIO_ADDRESS = DEFAULT_LM_STUDIO_BASE_URL

const provider = {
  label: 'LM Studio',
  codePrefix: 'lm_studio',
  invalidUrlCode: 'invalid_lm_studio_url',
  normalizeBaseUrl: (value) => normalizeLmStudioBaseUrl(value),
}

export const normalizeLmStudioBaseUrl = (value) =>
  normalizeLocalOpenAIBaseUrl({
    value,
    label: 'LM Studio',
    invalidCode: 'invalid_lm_studio_url',
  })

const listLmStudioVisionModels = async (normalizedBaseUrl, signal) => {
  try {
    const nativeUrl = new URL(normalizedBaseUrl)
    const apiRoot = nativeUrl.pathname.replace(/\/v1$/, '')
    nativeUrl.pathname = `${apiRoot}/api/v0/models`
    nativeUrl.search = ''
    nativeUrl.hash = ''
    const response = await fetch(nativeUrl.toString(), {
      method: 'GET',
      redirect: 'error',
      signal: signal
        ? AbortSignal.any([signal, AbortSignal.timeout(REQUEST_TIMEOUT)])
        : AbortSignal.timeout(REQUEST_TIMEOUT),
    })
    if (!response.ok) {
      return []
    }
    const text = await response.text()
    if (Buffer.byteLength(text) > MAX_MODELS_RESPONSE_BYTES) {
      return []
    }
    const body = JSON.parse(text)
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
  const discovered = await listOpenAIModels({ baseUrl, signal, provider })
  const models = discovered.map((item) => item.model)
  return {
    models,
    visionModels: await listLmStudioVisionModels(normalizeLmStudioBaseUrl(baseUrl), signal),
  }
}

export const openLmStudioChat = ({
  baseUrl,
  model,
  messages,
  maxTokens,
  reasoningEffort,
  signal,
}) =>
  openLocalOpenAIChat({
    baseUrl,
    model,
    messages,
    maxTokens,
    reasoningEffort,
    signal,
    provider,
  })
