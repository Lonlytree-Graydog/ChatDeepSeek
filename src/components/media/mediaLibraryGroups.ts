import type { GeneratedMedia } from '../../services/chat/db.js'

export const mediaLibraryKinds = ['video', 'image', 'audio'] as const

export type MediaLibraryKind = (typeof mediaLibraryKinds)[number]

type MediaLibraryItem = Pick<GeneratedMedia, 'kind' | 'createdAt'>

export const groupMediaLibrary = <T extends MediaLibraryItem>(
  items: readonly T[]
): Record<MediaLibraryKind, T[]> => {
  const groups: Record<MediaLibraryKind, T[]> = {
    video: [],
    image: [],
    audio: [],
  }

  for (const item of items) {
    groups[item.kind].push(item)
  }

  for (const kind of mediaLibraryKinds) {
    groups[kind].sort((a, b) => b.createdAt - a.createdAt)
  }

  return groups
}
