import { create } from 'zustand'
import type { MediaKind } from '../../services/api/media.js'
import type { ComposerMode } from './mediaModes.js'

export type { ComposerMode } from './mediaModes.js'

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

type MediaSnapshot = Pick<
  MediaState,
  'providerId' | 'model' | 'voice' | 'mediaCount' | 'imageSize' | 'videoSize'
>

type MediaProfile = MediaSnapshot & {
  mode: ComposerMode
  modes?: Partial<Record<MediaKind, MediaSnapshot>>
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
const SESSION_PROFILES_KEY = 'chat-deepseek:media-session-profiles'
const DRAFT_PROFILE_KEY = '__draft__'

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
const initialProfile = (): MediaProfile => ({
  mode: initialMode(),
  providerId: read(PROVIDER_KEY),
  model: read(MODEL_KEY),
  voice: read(VOICE_KEY),
  mediaCount: [1, 2, 3, 4].includes(savedCount) ? savedCount : 1,
  imageSize: read(IMAGE_SIZE_KEY),
  videoSize: read(VIDEO_SIZE_KEY),
})

const snapshotFromState = (state: MediaState): MediaSnapshot => ({
  providerId: state.providerId,
  model: state.model,
  voice: state.voice,
  mediaCount: state.mediaCount,
  imageSize: state.imageSize,
  videoSize: state.videoSize,
})

const snapshotFromProfile = (profile: MediaProfile): MediaSnapshot => ({
  providerId: profile.providerId,
  model: profile.model,
  voice: profile.voice,
  mediaCount: profile.mediaCount,
  imageSize: profile.imageSize,
  videoSize: profile.videoSize,
})

const readProfiles = (): Record<string, Partial<MediaProfile>> => {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(SESSION_PROFILES_KEY) ?? '{}')
    return typeof value === 'object' && value !== null
      ? (value as Record<string, Partial<MediaProfile>>)
      : {}
  } catch {
    return {}
  }
}

const writeProfiles = (profiles: Record<string, Partial<MediaProfile>>) => {
  try {
    localStorage.setItem(SESSION_PROFILES_KEY, JSON.stringify(profiles))
  } catch {
    // Session controls remain available for the current app session.
  }
}

const normalizeProfile = (
  profile: Partial<MediaProfile> | undefined,
  fallback: MediaProfile
): MediaProfile => {
  const base = snapshotFromProfile(fallback)
  const controls = (value: Partial<MediaSnapshot> | undefined, base: MediaSnapshot) => ({
    providerId: typeof value?.providerId === 'string' ? value.providerId : base.providerId,
    model: typeof value?.model === 'string' ? value.model : base.model,
    voice: typeof value?.voice === 'string' ? value.voice : base.voice,
    mediaCount:
      typeof value?.mediaCount === 'number' && [1, 2, 3, 4].includes(value.mediaCount)
        ? value.mediaCount
        : base.mediaCount,
    imageSize: typeof value?.imageSize === 'string' ? value.imageSize : base.imageSize,
    videoSize: typeof value?.videoSize === 'string' ? value.videoSize : base.videoSize,
  })
  const modes = Object.fromEntries(
    (['image', 'audio', 'video'] as const).flatMap((kind) => {
      const value = profile?.modes?.[kind]
      return value ? [[kind, controls(value, base)]] : []
    })
  ) as Partial<Record<MediaKind, MediaSnapshot>>
  return {
    mode:
      profile?.mode === 'image' ||
      profile?.mode === 'audio' ||
      profile?.mode === 'video' ||
      profile?.mode === 'chat'
        ? profile.mode
        : fallback.mode,
    ...controls(profile, base),
    ...(Object.keys(modes).length > 0 ? { modes } : {}),
  }
}

const fallbackProfile = initialProfile()
let activeProfileKey = DRAFT_PROFILE_KEY

const persistProfile = () => {
  const state = useMediaComposer.getState()
  const profiles = readProfiles()
  const previous = profiles[activeProfileKey]
  const modes = { ...(previous?.modes ?? {}) }
  if (state.mode !== 'chat') {
    modes[state.mode] = snapshotFromState(state)
  }
  profiles[activeProfileKey] = {
    ...snapshotFromState(state),
    mode: state.mode,
    ...(Object.keys(modes).length > 0 ? { modes } : {}),
  }
  writeProfiles(profiles)
}

export const useMediaComposer = create<MediaState>(() => ({
  ...fallbackProfile,
  controlsCollapsed: read(CONTROLS_COLLAPSED_KEY) === '1',
  libraryOpen: false,
}))

/** 切换对话时装载该对话上次使用的媒体控件；新会话继承当前草稿栏。 */
export const bindMediaSession = (sessionId: string | null) => {
  const key = sessionId ? `session:${sessionId}` : DRAFT_PROFILE_KEY
  const profiles = readProfiles()
  const profile = normalizeProfile(
    profiles[key] ?? (sessionId ? profiles[DRAFT_PROFILE_KEY] : undefined),
    fallbackProfile
  )
  const controls = {
    mode: profile.mode,
    ...snapshotFromProfile(profile),
  }
  activeProfileKey = key
  useMediaComposer.setState(controls)
  if (sessionId && !profiles[key]) {
    profiles[key] = profile
    writeProfiles(profiles)
  }
}

export const setComposerMode = (mode: ComposerMode) => {
  const current = useMediaComposer.getState()
  if (current.mode === mode) {
    return
  }
  persistProfile()
  const target = readProfiles()[activeProfileKey]?.modes?.[mode as MediaKind]
  write(MODE_KEY, mode)
  useMediaComposer.setState({ mode, ...(target ?? {}) })
  persistProfile()
}

export const setMediaProvider = (providerId: string) => {
  write(PROVIDER_KEY, providerId)
  useMediaComposer.setState({ providerId })
  persistProfile()
}

export const setMediaModel = (model: string) => {
  write(MODEL_KEY, model)
  useMediaComposer.setState({ model })
  persistProfile()
}

export const setMediaVoice = (voice: string) => {
  write(VOICE_KEY, voice)
  useMediaComposer.setState({ voice })
  persistProfile()
}

export const setMediaCount = (mediaCount: number) => {
  const normalized = Math.min(4, Math.max(1, Math.round(mediaCount)))
  write(MEDIA_COUNT_KEY, String(normalized))
  useMediaComposer.setState({ mediaCount: normalized })
  persistProfile()
}

export const setMediaImageSize = (imageSize: string) => {
  write(IMAGE_SIZE_KEY, imageSize)
  useMediaComposer.setState({ imageSize })
  persistProfile()
}

export const setMediaVideoSize = (videoSize: string) => {
  write(VIDEO_SIZE_KEY, videoSize)
  useMediaComposer.setState({ videoSize })
  persistProfile()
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
