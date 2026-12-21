export type LmStudioProfileDraft = {
  model: string
  contextWindow: string
  supportsImages: boolean
}

export type LocalEngineProfileDraft = LmStudioProfileDraft

export type DiscoveredLocalModel = {
  model: string
  contextWindow: number
  supportsImages: boolean
}

/** 合并带能力元数据的本地模型；已配置模型以提供方的最新能力为准。 */
export const mergeDiscoveredLocalModels = ({
  profiles,
  discoveredModels,
  defaultContextWindow,
  maxModels,
}: {
  profiles: readonly LocalEngineProfileDraft[]
  discoveredModels: readonly DiscoveredLocalModel[]
  defaultContextWindow: number
  maxModels: number
}): LocalEngineProfileDraft[] => {
  const discovered = new Map(discoveredModels.map((item) => [item.model, item]))
  const next = profiles.map((profile) => {
    const model = profile.model.trim()
    const available = discovered.get(model)
    return available
      ? {
          ...profile,
          contextWindow: String(available.contextWindow),
          supportsImages: available.supportsImages,
        }
      : { ...profile }
  })
  const configured = new Set(next.map((profile) => profile.model.trim()).filter(Boolean))

  for (const model of discoveredModels) {
    if (configured.has(model.model)) {
      continue
    }
    const draft = {
      model: model.model,
      contextWindow: String(model.contextWindow || defaultContextWindow),
      supportsImages: model.supportsImages,
    }
    const blankIndex = next.findIndex((profile) => !profile.model.trim())
    if (blankIndex >= 0) {
      next[blankIndex] = draft
    } else if (next.length < maxModels) {
      next.push(draft)
    } else {
      break
    }
    configured.add(model.model)
  }
  return next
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
