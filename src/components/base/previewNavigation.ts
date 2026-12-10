export type PreviewNavigationEdge = 'next' | 'previous'

export const previewNavigationEdge = (
  clientX: number,
  viewportLeft: number,
  viewportWidth: number
): PreviewNavigationEdge | null => {
  if (viewportWidth <= 0) {
    return null
  }
  const offset = clientX - viewportLeft
  if (offset < 0 || offset > viewportWidth) {
    return null
  }
  const edgeReach = Math.min(180, Math.max(72, viewportWidth * 0.18))
  if (offset <= edgeReach) {
    return 'previous'
  }
  if (viewportWidth - offset <= edgeReach) {
    return 'next'
  }
  return null
}

export const adjacentMediaIndex = (
  length: number,
  currentIndex: number,
  direction: -1 | 1
): number => {
  if (length <= 0 || currentIndex < 0 || currentIndex >= length) {
    return -1
  }
  return (currentIndex + direction + length) % length
}
