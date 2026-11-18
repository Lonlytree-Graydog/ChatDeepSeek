const MAX_PROMPT_LENGTH = 4000
export type VisualMediaKind = 'image' | 'video'

/** 多结果生成时，每次上游请求只允许返回一个独立媒体文件。 */
export const buildSingleVisualPrompt = (
  prompt: string,
  index: number,
  count: number,
  kind: VisualMediaKind
) => {
  const normalized = prompt.trim()
  if (count <= 1) {
    return normalized
  }
  const outputRule =
    kind === 'video'
      ? `Generate exactly one standalone video file for output ${index + 1} of ${count}. Do not create a storyboard, contact sheet, split-screen, multi-panel layout, or combine multiple requested clips into one video file.`
      : `Generate exactly one standalone image for output ${index + 1} of ${count}. Do not create a collage, grid, contact sheet, split-screen, comic strip, multi-panel layout, or multiple variations inside the image.`
  return `${normalized}

Single-output requirement: ${outputRule} If the request names multiple subjects, scenes, seasons, or variations, depict only one distinct item in this result.`
}

export const buildSingleImagePrompt = (prompt: string, index: number, count: number) =>
  buildSingleVisualPrompt(prompt, index, count, 'image')

export const buildSingleVideoPrompt = (prompt: string, index: number, count: number) =>
  buildSingleVisualPrompt(prompt, index, count, 'video')

export const fallbackVisualPrompts = (
  prompt: string,
  count: number,
  kind: VisualMediaKind
) =>
  Array.from({ length: count }, (_, index) =>
    buildSingleVisualPrompt(prompt, index, count, kind)
  )

export const fallbackImagePrompts = (prompt: string, count: number) =>
  fallbackVisualPrompts(prompt, count, 'image')

export const fallbackVideoPrompts = (prompt: string, count: number) =>
  fallbackVisualPrompts(prompt, count, 'video')

/** 解析规划模型返回的 JSON 数组；格式不完整时交给单图约束回退。 */
export const parseImagePromptPlan = (raw: string, count: number): string[] | null => {
  const text = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')
  const candidates = [text]
  const start = text.indexOf('[')
  const end = text.lastIndexOf(']')
  if (start >= 0 && end > start) {
    candidates.push(text.slice(start, end + 1))
  }

  for (const candidate of candidates) {
    try {
      const value: unknown = JSON.parse(candidate)
      const values =
        Array.isArray(value)
          ? value
          : typeof value === 'object' &&
              value !== null &&
              'prompts' in value &&
              Array.isArray(value.prompts)
            ? value.prompts
            : null
      if (
        values?.length !== count ||
        !values.every(
          (item) =>
            typeof item === 'string' &&
            item.trim().length > 0 &&
            item.trim().length <= MAX_PROMPT_LENGTH
        )
      ) {
        continue
      }
      const prompts = values.map((item) => item.trim())
      if (new Set(prompts).size === count) {
        return prompts
      }
    } catch {
      // 尝试下一个候选片段。
    }
  }
  return null
}

export const visualPromptPlannerSystem = (count: number, kind: VisualMediaKind) => {
  const label = kind === 'video' ? 'video' : 'image'
  return `You prepare ${label}-generation prompts.
Convert the user's request into exactly ${count} independent single-${label} prompts.
Return ONLY a JSON array of ${count} strings. Do not return Markdown or explanations.
Every string must describe exactly one standalone ${label} file and must be usable on its own.
If the request names multiple subjects, scenes, seasons, or variations, assign one distinct item to each prompt and cover the full request.
Preserve the requested visual style, important details, language, and aspect ratio.
Never ask for a collage, grid, contact sheet, storyboard, split-screen, multi-panel layout, or multiple independent results inside one ${label} file.`
}
