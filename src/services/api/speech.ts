import { create } from 'zustand'
import { ApiError, API_ORIGIN, request } from './client.js'

/**
 * 语音接口：
 * - ASR：POST /speech/transcribe，读取应用选择的云端或本机识别服务
 * - TTS：POST /v1/tools/tts，返回音频字节流（产出首帧后即返回 200）
 * 请求由本地后端代理，鉴权在服务端完成。
 */
const TOOLS_BASE_URL = `${API_ORIGIN}/v1/tools`
const SPEECH_CONFIG_URL = `${API_ORIGIN}/speech/config`
const SPEECH_TRANSCRIBE_URL = `${API_ORIGIN}/speech/transcribe`

export type SpeechRecognitionProvider = 'deepseek' | 'openAICompatible' | 'capsWriter'

export type SpeechRecognitionConfig = {
  provider: SpeechRecognitionProvider
  capsWriterUrl: string
  openAICompatibleBaseUrl: string
  openAICompatibleModel: string
  openAICompatibleApiKeyConfigured: boolean
}

export type SpeechRecognitionConfigInput = {
  provider: SpeechRecognitionProvider
  capsWriterUrl: string
  openAICompatibleBaseUrl: string
  openAICompatibleModel: string
  openAICompatibleApiKey?: string
}

const DEFAULT_SPEECH_RECOGNITION: SpeechRecognitionConfig = {
  provider: 'deepseek',
  capsWriterUrl: 'ws://127.0.0.1:6016',
  openAICompatibleBaseUrl: '',
  openAICompatibleModel: '',
  openAICompatibleApiKeyConfigured: false,
}

const readSpeechRecognitionConfig = (value: unknown): SpeechRecognitionConfig => {
  if (
    typeof value !== 'object' ||
    value === null ||
    !('provider' in value) ||
    (value.provider !== 'deepseek' &&
      value.provider !== 'openAICompatible' &&
      value.provider !== 'capsWriter') ||
    !('capsWriterUrl' in value) ||
    typeof value.capsWriterUrl !== 'string' ||
    !('openAICompatibleBaseUrl' in value) ||
    typeof value.openAICompatibleBaseUrl !== 'string' ||
    !('openAICompatibleModel' in value) ||
    typeof value.openAICompatibleModel !== 'string' ||
    !('openAICompatibleApiKeyConfigured' in value) ||
    typeof value.openAICompatibleApiKeyConfigured !== 'boolean'
  ) {
    throw new ApiError('protocol', 'Invalid speech recognition settings')
  }
  return {
    provider: value.provider,
    capsWriterUrl: value.capsWriterUrl,
    openAICompatibleBaseUrl: value.openAICompatibleBaseUrl,
    openAICompatibleModel: value.openAICompatibleModel,
    openAICompatibleApiKeyConfigured: value.openAICompatibleApiKeyConfigured,
  }
}

export const getSpeechRecognitionConfig = async (
  signal?: AbortSignal
): Promise<SpeechRecognitionConfig> => {
  const response = await request(SPEECH_CONFIG_URL, { signal })
  return readSpeechRecognitionConfig(await response.json().catch(() => null))
}

export const saveSpeechRecognitionConfig = async (
  input: SpeechRecognitionConfigInput,
  signal?: AbortSignal
): Promise<SpeechRecognitionConfig> => {
  const response = await request(SPEECH_CONFIG_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
    signal,
  })
  return readSpeechRecognitionConfig(await response.json().catch(() => null))
}

type SpeechRecognitionState = {
  config: SpeechRecognitionConfig
  loaded: boolean
  loading: boolean
}

export const useSpeechRecognitionConfig = create<SpeechRecognitionState>(() => ({
  config: DEFAULT_SPEECH_RECOGNITION,
  loaded: false,
  loading: false,
}))

let configRequest: Promise<SpeechRecognitionConfig> | null = null

export const loadSpeechRecognitionConfig = async () => {
  if (configRequest) {
    return configRequest
  }
  useSpeechRecognitionConfig.setState({ loading: true })
  configRequest = getSpeechRecognitionConfig()
    .then((config) => {
      useSpeechRecognitionConfig.setState({ config, loaded: true, loading: false })
      return config
    })
    .catch((error) => {
      useSpeechRecognitionConfig.setState({ loading: false })
      throw error
    })
    .finally(() => {
      configRequest = null
    })
  return configRequest
}

export const storeSpeechRecognitionConfig = async (input: SpeechRecognitionConfigInput) => {
  const config = await saveSpeechRecognitionConfig(input)
  useSpeechRecognitionConfig.setState({ config, loaded: true, loading: false })
  return config
}

export type TtsVoice = 'stella' | 'tide'

/** TTS 输出的裸 PCM 参数：24kHz、单声道、16-bit 小端 */
export const TTS_SAMPLE_RATE = 24000

/** 语音识别：audio 为 16 kHz 单声道 PCM WAV，时长不超过 120 秒、大小不超过 8 MiB */
export const transcribe = async (audio: Blob, signal?: AbortSignal): Promise<string> => {
  const response = await request(SPEECH_TRANSCRIBE_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'audio/wav' },
    body: audio,
    signal,
  })
  const raw = await response.text()
  let body: unknown
  try {
    body = JSON.parse(raw)
  } catch {
    throw new ApiError('protocol', raw)
  }
  if (
    typeof body !== 'object' ||
    body === null ||
    !('text' in body) ||
    typeof body.text !== 'string'
  ) {
    throw new ApiError('protocol', raw)
  }
  return body.text
}

/** 语音合成：返回裸 PCM 字节流；服务端默认过滤代码块、表格、引用标记与长公式 */
export const synthesize = async (
  text: string,
  voice: TtsVoice,
  signal: AbortSignal
): Promise<ReadableStream<Uint8Array>> => {
  const response = await request(`${TOOLS_BASE_URL}/tts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, voice_id: voice, format: 'pcm', filter_markdown: true }),
    signal,
  })
  if (!response.body) {
    throw new ApiError('protocol', await response.text())
  }
  return response.body
}
