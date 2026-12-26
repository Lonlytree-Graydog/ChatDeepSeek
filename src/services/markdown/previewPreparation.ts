const PREVIEW_PREPARATION_TIMEOUT_MS = 3_000

/**
 * Keep a preview source usable when optional enhancement (currently TeX
 * rendering) fails or stalls, so callers can open the complete fallback
 * exactly once.
 */
export const preparePreviewWithFallback = async (
  source: string,
  prepare: (source: string) => Promise<string>,
  timeoutMs = PREVIEW_PREPARATION_TIMEOUT_MS
) => {
  let timeout: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      prepare(source),
      new Promise<string>((resolve) => {
        timeout = setTimeout(() => resolve(source), timeoutMs)
      }),
    ])
  } catch {
    return source
  } finally {
    if (timeout !== undefined) {
      clearTimeout(timeout)
    }
  }
}
