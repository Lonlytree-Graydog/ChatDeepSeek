/** 所有 DeepSeek 文本请求统一携带的助手身份说明。 */
export const DEEPSEEK_SYSTEM_PROMPT = '该助手为DeepSeek，由深度求索公司创造。'

/** LM Studio 中的模型可能是任意本地模型，不能沿用 DeepSeek 身份。 */
export const LM_STUDIO_SYSTEM_PROMPT = 'You are a helpful assistant.'

/** 全局提示词上限需与设置页计数器保持一致。 */
export const MAX_GLOBAL_CHAT_PROMPT_LENGTH = 4_000

/** 把用户全局提示词追加到基础身份提示之后；空内容保持原有请求不变。 */
export const composeChatSystemPrompt = (customPrompt: string): string => {
  const prompt = customPrompt.trim()
  return prompt
    ? `${DEEPSEEK_SYSTEM_PROMPT}\n\n以下是用户设置的全局指令，请在后续文本对话中持续遵循：\n${prompt}`
    : DEEPSEEK_SYSTEM_PROMPT
}

/** 本地文本请求使用中性身份，并沿用用户明确设置的全局指令。 */
export const composeLocalChatSystemPrompt = (customPrompt: string): string => {
  const prompt = customPrompt.trim()
  return prompt
    ? `${LM_STUDIO_SYSTEM_PROMPT}\n\nUser-defined global instructions to follow in text chat:\n${prompt}`
    : LM_STUDIO_SYSTEM_PROMPT
}

/** 保留旧名称供既有调用方使用；所有本机 OpenAI 兼容引擎共用同一提示词边界。 */
export const composeLmStudioSystemPrompt = composeLocalChatSystemPrompt
