import { create } from 'zustand'
import type { MediaKind } from '../../services/api/media.js'
import { createId } from '../../utils/id.js'

export type ComposerMode = 'chat' | MediaKind

type MediaRequest = {
  id: string
  prompt: string
  kind: MediaKind
  providerId: string
  model: string
}

type MediaState = {
  mode: ComposerMode
  providerId: string
  model: string
  studioOpen: boolean
  request: MediaRequest | null
}

const MODE_KEY = 'chat-deepseek:media-mode'
const PROVIDER_KEY = 'chat-deepseek:media-provider'
const MODEL_KEY = 'chat-deepseek:media-model'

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
  studioOpen: false,
  request: null,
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

export const requestMediaGeneration = (request: Omit<MediaRequest, 'id'>) => {
  useMediaComposer.setState({
    studioOpen: true,
    request: { ...request, id: createId() },
  })
}

export const openMediaLibrary = () => {
  useMediaComposer.setState({ studioOpen: true, request: null })
}

export const closeMediaStudio = () => useMediaComposer.setState({ studioOpen: false })
