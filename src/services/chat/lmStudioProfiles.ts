export type LmStudioProfileDraft = {
  model: string
  contextWindow: string
  supportsImages: boolean
}

/** 合并模型列表读取结果：保留已有配置，自动补齐所有尚未配置的模型。 */
export const mergeDiscoveredLmStudioModels = ({
  profiles,
  availableModels,
  visionModels,
  defaultContextWindow,
  maxModels,
}: {
  profiles: readonly LmStudioProfileDraft[]
  availableModels: readonly string[]
  visionModels: readonly string[]
  defaultContextWindow: number
  maxModels: number
}): LmStudioProfileDraft[] => {
  const available = new Set(availableModels)
  const vision = new Set(visionModels)
  const next = profiles.map((profile) => {
    const model = profile.model.trim()
    return available.has(model) ? { ...profile, supportsImages: vision.has(model) } : { ...profile }
  })
  const configured = new Set(next.map((profile) => profile.model.trim()).filter(Boolean))

  for (const model of availableModels) {
    if (configured.has(model)) {
      continue
    }
    const blankIndex = next.findIndex((profile) => !profile.model.trim())
    if (blankIndex >= 0) {
      next[blankIndex] = {
        ...next[blankIndex],
        model,
        supportsImages: vision.has(model),
      }
    } else if (next.length < maxModels) {
      next.push({
        model,
        contextWindow: String(defaultContextWindow),
        supportsImages: vision.has(model),
      })
    } else {
      break
    }
    configured.add(model)
  }
  return next
}
