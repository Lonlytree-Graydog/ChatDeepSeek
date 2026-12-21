import {
  listOpenAIModels,
  LocalOpenAIRequestError,
  normalizeLocalOpenAIBaseUrl,
  openLocalOpenAIChat,
} from './local-openai-chat.js'

const DEFAULT_STRATA_BASE_URL = 'http://127.0.0.1:8080/v1'

export const StrataRequestError = LocalOpenAIRequestError
export const DEFAULT_STRATA_ADDRESS = DEFAULT_STRATA_BASE_URL

const provider = {
  label: 'Strata',
  codePrefix: 'strata',
  invalidUrlCode: 'invalid_strata_url',
  normalizeBaseUrl: (value) => normalizeStrataBaseUrl(value),
}

export const normalizeStrataBaseUrl = (value) =>
  normalizeLocalOpenAIBaseUrl({
    value,
    label: 'Strata',
    invalidCode: 'invalid_strata_url',
  })

export const listStrataModels = async (baseUrl, apiKey, signal) => {
  const models = await listOpenAIModels({ baseUrl, apiKey, signal, provider })
  return {
    models: models.slice(0, 32).map((item) => ({
      model: item.model,
      contextWindow: item.contextWindow ?? 8192,
      supportsImages: item.supportsImages === true,
    })),
  }
}

export const openStrataChat = ({
  baseUrl,
  apiKey,
  model,
  messages,
  maxTokens,
  reasoningEffort,
  signal,
}) =>
  openLocalOpenAIChat({
    baseUrl,
    apiKey,
    model,
    messages,
    maxTokens,
    reasoningEffort,
    signal,
    provider,
  })
