export const normalizeImageUrl = (value: string | undefined) => {
  const candidate = value?.trim()
  if (!candidate) {
    return null
  }
  try {
    const url = new URL(candidate)
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null
  } catch {
    return null
  }
}
