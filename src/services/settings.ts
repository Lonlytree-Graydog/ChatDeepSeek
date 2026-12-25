import { create } from 'zustand'
import type { TtsVoice } from './api/speech.js'
import { normalizeLocation, type UserLocation } from './location.js'
import {
  decodeKeyboardShortcut,
  decodeVoiceInputShortcut,
  encodeKeyboardShortcut,
  type KeyboardShortcut,
} from './shortcuts.js'

export type Locale = 'zh-CN' | 'en-US'

/** 主题偏好；默认跟随系统 */
export type ThemePreference = 'light' | 'dark' | 'system'

/** PDF、Word、PPT、Excel 上传时使用的云端解析模式 */
export type DocumentParseMode = 'text_recognition' | 'rich_layout_recognition'

/**
 * 本机设置，存 localStorage：语言、主题、位置、朗读音色、文档解析模式、
 * 快捷键、AI 问候语、全局提示词、深度思考与智能搜索开关、侧边栏收起状态。
 * API Key 只保存在本地后端。
 */
type Settings = {
  /** 由本地后端返回的配置状态 */
  apiKeyConfigured: boolean
  locale: Locale
  themePreference: ThemePreference
  location: UserLocation | null
  ttsVoice: TtsVoice
  documentParseMode: DocumentParseMode
  mediaLabelsExpanded: boolean
  mediaModeShortcut: KeyboardShortcut
  voiceInputShortcut: KeyboardShortcut
  contextRingShowsValue: boolean
  thinking: boolean
  search: boolean
  replyAsMarkdownFile: boolean
  modelReplyFileName: boolean
  collapseThinkingProcess: boolean
  deepSeekProSwitchNoticeEnabled: boolean
  siderCollapsed: boolean
  aiGreetingEnabled: boolean
  globalChatPrompt: string
}

const KEYS = {
  locale: 'chat-demo:locale',
  location: 'chat-demo:location',
  themePreference: 'chat-demo:theme-preference',
  ttsVoice: 'chat-demo:tts-voice',
  documentParseMode: 'chat-demo:document-parse-mode',
  mediaLabelsExpanded: 'chat-demo:media-labels-expanded',
  mediaModeShortcut: 'chat-demo:media-mode-shortcut',
  voiceInputShortcut: 'chat-demo:voice-input-shortcut',
  contextRingShowsValue: 'chat-demo:context-ring-shows-value',
  thinking: 'chat-demo:thinking',
  search: 'chat-demo:search',
  replyAsMarkdownFile: 'chat-demo:reply-as-markdown-file',
  modelReplyFileName: 'chat-demo:model-reply-file-name',
  collapseThinkingProcess: 'chat-demo:collapse-thinking-process',
  deepSeekProSwitchNoticeEnabled: 'chat-demo:deepseek-pro-switch-notice',
  siderCollapsed: 'chat-demo:sider-collapsed',
  aiGreetingEnabled: 'chat-demo:ai-greeting-enabled',
  globalChatPrompt: 'chat-demo:global-chat-prompt',
} as const

const LEGACY_API_KEY = 'chat-demo:api-key'

const read = (key: string) => {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

const write = (key: string, value: string | null) => {
  try {
    if (value === null) {
      localStorage.removeItem(key)
    } else {
      localStorage.setItem(key, value)
    }
  } catch {
    // 存储不可用时只在内存中生效
  }
}

// 升级旧版本时清掉浏览器中的明文 Key；新 Key 只交给本地后端保存。
if (typeof localStorage !== 'undefined') {
  try {
    localStorage.removeItem(LEGACY_API_KEY)
  } catch {
    // 存储不可用时没有可清理的旧值
  }
}

/** 位置选择模式跟随浏览器语言，与应用内选择的界面语言无关。 */
export const isChineseBrowser = (): boolean =>
  (typeof navigator === 'undefined' ? 'zh' : navigator.language).toLowerCase().startsWith('zh')

const initialLocale = (): Locale => {
  const saved = read(KEYS.locale)
  if (saved === 'zh-CN' || saved === 'en-US') {
    return saved
  }
  return isChineseBrowser() ? 'zh-CN' : 'en-US'
}

const initialLocation = (): UserLocation | null => {
  try {
    const location = normalizeLocation(JSON.parse(read(KEYS.location) ?? 'null'))
    if (!location) {
      return null
    }
    return isChineseBrowser()
      ? location.region === 'CN' && location.province
        ? location
        : null
      : { region: location.region }
  } catch {
    return null
  }
}

/** 未保存过时跟随系统 */
const initialThemePreference = (): ThemePreference => {
  const saved = read(KEYS.themePreference)
  return saved === 'light' || saved === 'dark' ? saved : 'system'
}

/** 未保存过时使用服务端默认音色 stella（海星） */
const initialTtsVoice = (): TtsVoice => (read(KEYS.ttsVoice) === 'tide' ? 'tide' : 'stella')

const initialDocumentParseMode = (): DocumentParseMode =>
  read(KEYS.documentParseMode) === 'text_recognition'
    ? 'text_recognition'
    : 'rich_layout_recognition'

export const useSettings = create<Settings>(() => ({
  apiKeyConfigured: false,
  locale: initialLocale(),
  location: initialLocation(),
  themePreference: initialThemePreference(),
  ttsVoice: initialTtsVoice(),
  documentParseMode: initialDocumentParseMode(),
  mediaLabelsExpanded: read(KEYS.mediaLabelsExpanded) === 'true',
  mediaModeShortcut: decodeKeyboardShortcut(read(KEYS.mediaModeShortcut)),
  voiceInputShortcut: decodeVoiceInputShortcut(read(KEYS.voiceInputShortcut)),
  contextRingShowsValue: read(KEYS.contextRingShowsValue) === 'true',
  thinking: read(KEYS.thinking) === 'true',
  search: read(KEYS.search) === 'true',
  replyAsMarkdownFile: read(KEYS.replyAsMarkdownFile) === 'true',
  modelReplyFileName: read(KEYS.modelReplyFileName) === 'true',
  collapseThinkingProcess: read(KEYS.collapseThinkingProcess) === 'true',
  deepSeekProSwitchNoticeEnabled: read(KEYS.deepSeekProSwitchNoticeEnabled) !== 'false',
  siderCollapsed: read(KEYS.siderCollapsed) === 'true',
  aiGreetingEnabled: read(KEYS.aiGreetingEnabled) === 'true',
  globalChatPrompt: read(KEYS.globalChatPrompt) ?? '',
}))

export const setLocale = (locale: Locale) => {
  write(KEYS.locale, locale)
  useSettings.setState({ locale })
}

export const setLocation = (value: UserLocation | null) => {
  const location = normalizeLocation(value)
  write(KEYS.location, location ? JSON.stringify(location) : null)
  useSettings.setState({ location })
}

export const setThemePreference = (themePreference: ThemePreference) => {
  write(KEYS.themePreference, themePreference)
  useSettings.setState({ themePreference })
}

export const setTtsVoice = (ttsVoice: TtsVoice) => {
  write(KEYS.ttsVoice, ttsVoice)
  useSettings.setState({ ttsVoice })
}

export const setDocumentParseMode = (documentParseMode: DocumentParseMode) => {
  write(KEYS.documentParseMode, documentParseMode)
  useSettings.setState({ documentParseMode })
}

export const setMediaLabelsExpanded = (mediaLabelsExpanded: boolean) => {
  write(KEYS.mediaLabelsExpanded, String(mediaLabelsExpanded))
  useSettings.setState({ mediaLabelsExpanded })
}

export const setMediaModeShortcut = (mediaModeShortcut: KeyboardShortcut) => {
  write(KEYS.mediaModeShortcut, encodeKeyboardShortcut(mediaModeShortcut))
  useSettings.setState({ mediaModeShortcut })
}

export const setVoiceInputShortcut = (voiceInputShortcut: KeyboardShortcut) => {
  write(KEYS.voiceInputShortcut, encodeKeyboardShortcut(voiceInputShortcut))
  useSettings.setState({ voiceInputShortcut })
}

export const setContextRingShowsValue = (contextRingShowsValue: boolean) => {
  write(KEYS.contextRingShowsValue, String(contextRingShowsValue))
  useSettings.setState({ contextRingShowsValue })
}

export const setApiKeyConfigured = (apiKeyConfigured: boolean) => {
  useSettings.setState({ apiKeyConfigured })
}

export const setThinking = (thinking: boolean) => {
  write(KEYS.thinking, String(thinking))
  useSettings.setState({ thinking })
}

export const setSearch = (search: boolean) => {
  write(KEYS.search, String(search))
  useSettings.setState({ search })
}

export const setReplyAsMarkdownFile = (replyAsMarkdownFile: boolean) => {
  write(KEYS.replyAsMarkdownFile, String(replyAsMarkdownFile))
  useSettings.setState({ replyAsMarkdownFile })
}

export const setModelReplyFileName = (modelReplyFileName: boolean) => {
  write(KEYS.modelReplyFileName, String(modelReplyFileName))
  useSettings.setState({ modelReplyFileName })
}

export const setDeepSeekProSwitchNoticeEnabled = (deepSeekProSwitchNoticeEnabled: boolean) => {
  write(KEYS.deepSeekProSwitchNoticeEnabled, String(deepSeekProSwitchNoticeEnabled))
  useSettings.setState({ deepSeekProSwitchNoticeEnabled })
}

export const setCollapseThinkingProcess = (collapseThinkingProcess: boolean) => {
  write(KEYS.collapseThinkingProcess, String(collapseThinkingProcess))
  useSettings.setState({ collapseThinkingProcess })
}

export const setSiderCollapsed = (siderCollapsed: boolean) => {
  write(KEYS.siderCollapsed, String(siderCollapsed))
  useSettings.setState({ siderCollapsed })
}

export const setAiGreetingEnabled = (aiGreetingEnabled: boolean) => {
  write(KEYS.aiGreetingEnabled, String(aiGreetingEnabled))
  useSettings.setState({ aiGreetingEnabled })
}

export const setGlobalChatPrompt = (globalChatPrompt: string) => {
  write(KEYS.globalChatPrompt, globalChatPrompt)
  useSettings.setState({ globalChatPrompt })
}
