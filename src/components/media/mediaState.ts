import { create } from 'zustand'
import type { MediaKind } from '../../services/api/media.js'

export type ComposerMode = 'chat' | MediaKind

type MediaState = {
  mode: ComposerMode
  providerId: string
  model: string
  voice: string
  imageCount: number
  libraryOpen: boolean
}

const MODE_KEY = 'chat-deepseek:media-mode'
const PROVIDER_KEY = 'chat-deepseek:media-provider'
const MODEL_KEY = 'chat-deepseek:media-model'
const VOICE_KEY = 'chat-deepseek:media-voice'
const IMAGE_COUNT_KEY = 'chat-deepseek:media-image-count'

const read = (key: string) => {
  try {
    return localStorage.getItem(key) ?? ''
  } catch {
    return ''
  }
}

const write = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value)
  } catch {
    // Selection remains usable for the current session.
  }
}

const initialMode = (): ComposerMode => {
  const value = read(MODE_KEY)
  return value === 'image' || value === 'audio' ? value : 'chat'
}

export const useMediaComposer = create<MediaState>(() => ({
  mode: initialMode(),
  providerId: read(PROVIDER_KEY),
  model: read(MODEL_KEY),
  voice: read(VOICE_KEY),
  imageCount: [1, 2, 3, 4].includes(Number(read(IMAGE_COUNT_KEY)))
    ? Number(read(IMAGE_COUNT_KEY))
    : 1,
  libraryOpen: false,
}))

export const setComposerMode = (mode: ComposerMode) => {
  write(MODE_KEY, mode)
  useMediaComposer.setState({ mode })
}

export const setMediaProvider = (providerId: string) => {
  write(PROVIDER_KEY, providerId)
  useMediaComposer.setState({ providerId })
}

export const setMediaModel = (model: string) => {
  write(MODEL_KEY, model)
  useMediaComposer.setState({ model })
}

export const setMediaVoice = (voice: string) => {
  write(VOICE_KEY, voice)
  useMediaComposer.setState({ voice })
}

export const setMediaImageCount = (imageCount: number) => {
  const normalized = Math.min(4, Math.max(1, Math.round(imageCount)))
  write(IMAGE_COUNT_KEY, String(normalized))
  useMediaComposer.setState({ imageCount: normalized })
}

export const openMediaLibrary = () => {
  useMediaComposer.setState({ libraryOpen: true })
}

export const closeMediaLibrary = () => useMediaComposer.setState({ libraryOpen: false })
