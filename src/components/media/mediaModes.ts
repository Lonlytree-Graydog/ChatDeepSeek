import type { MediaKind } from '../../services/api/media.js'

export type ComposerMode = 'chat' | MediaKind

export const composerModes = [
  'chat',
  'image',
  'audio',
  'video',
] as const satisfies readonly ComposerMode[]

export const nextComposerMode = (mode: ComposerMode): ComposerMode => {
  const index = composerModes.indexOf(mode)
  return composerModes[(index + 1) % composerModes.length]
}
