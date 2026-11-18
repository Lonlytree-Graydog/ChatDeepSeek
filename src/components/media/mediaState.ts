import { create } from 'zustand'
import type { MediaKind } from '../../services/api/media.js'

export type ComposerMode = 'chat' | MediaKind

type MediaState = {
  mode: ComposerMode
  providerId: string
  model: string
  voice: string
  mediaCount: number
  imageSize: string
  videoSize: string
  controlsCollapsed: boolean
  libraryOpen: boolean
}

const MODE_KEY = 'chat-deepseek:media-mode'
const PROVIDER_KEY = 'chat-deepseek:media-provider'
const MODEL_KEY = 'chat-deepseek:media-model'
const VOICE_KEY = 'chat-deepseek:media-voice'
const IMAGE_COUNT_KEY = 'chat-deepseek:media-image-count'
const MEDIA_COUNT_KEY = 'chat-deepseek:media-count'
const IMAGE_SIZE_KEY = 'chat-deepseek:media-image-size'
const VIDEO_SIZE_KEY = 'chat-deepseek:media-video-size'
const CONTROLS_COLLAPSED_KEY = 'chat-deepseek:media-controls-collapsed'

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
  return value === 'image' || value === 'audio' || value === 'video' ? value : 'chat'
}

const savedCount = Number(read(MEDIA_COUNT_KEY) || read(IMAGE_COUNT_KEY))

export const useMediaComposer = create<MediaState>(() => ({
  mode: initialMode(),
  providerId: read(PROVIDER_KEY),
  model: read(MODEL_KEY),
  voice: read(VOICE_KEY),
  mediaCount: [1, 2, 3, 4].includes(savedCount) ? savedCount : 1,
  imageSize: read(IMAGE_SIZE_KEY),
  videoSize: read(VIDEO_SIZE_KEY),
  controlsCollapsed: read(CONTROLS_COLLAPSED_KEY) === '1',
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

export const setMediaCount = (mediaCount: number) => {
  const normalized = Math.min(4, Math.max(1, Math.round(mediaCount)))
  write(MEDIA_COUNT_KEY, String(normalized))
  useMediaComposer.setState({ mediaCount: normalized })
}

export const setMediaImageSize = (imageSize: string) => {
  write(IMAGE_SIZE_KEY, imageSize)
  useMediaComposer.setState({ imageSize })
}

export const setMediaVideoSize = (videoSize: string) => {
  write(VIDEO_SIZE_KEY, videoSize)
  useMediaComposer.setState({ videoSize })
}

export const toggleMediaControls = () => {
  const controlsCollapsed = !useMediaComposer.getState().controlsCollapsed
  write(CONTROLS_COLLAPSED_KEY, controlsCollapsed ? '1' : '0')
  useMediaComposer.setState({ controlsCollapsed })
}

export const openMediaLibrary = () => {
  useMediaComposer.setState({ libraryOpen: true })
}

export const closeMediaLibrary = () => useMediaComposer.setState({ libraryOpen: false })
