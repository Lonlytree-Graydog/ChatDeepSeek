import type { CreateMessageRequest } from '../api/types.js'
import type { DeepSeekModelProfile } from './targets.js'

type DeepSeekServerTool = NonNullable<CreateMessageRequest['tools']>[number]

const serverTools = (search: boolean): DeepSeekServerTool[] => {
  const tools: DeepSeekServerTool[] = [{ type: 'deepseek_read_url', name: 'deepseek_read_url' }]
  if (search) {
    tools.push({ type: 'deepseek_web_search', name: 'deepseek_web_search' })
  }
  return tools
}

/**
 * 只返回模型能力表允许的扩展字段，避免搜索状态、历史配置或未命名会话把不支持的字段带入请求体。
 */
export const getDeepSeekRequestOptions = ({
  profile,
  search,
  includeTitle,
}: {
  profile: DeepSeekModelProfile | undefined
  search: boolean
  includeTitle: boolean
}): Pick<CreateMessageRequest, 'tools' | 'title'> => {
  const options: Pick<CreateMessageRequest, 'tools' | 'title'> = {}
  if (profile?.capabilities.serverTools) {
    options.tools = serverTools(search)
  }
  if (includeTitle && profile?.capabilities.inlineTitle) {
    options.title = { enabled: true }
  }
  return options
}
