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
 * 只返回当前 DeepSeek 模型实际支持的扩展字段。V4 Pro 当前不接受服务端工具和内联标题，
 * 因此普通对话、搜索状态或未命名会话都不能把 Flash 的字段带入它的请求体。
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
  if (profile?.supportsServerTools) {
    options.tools = serverTools(search)
  }
  if (includeTitle && profile?.supportsInlineTitle) {
    options.title = { enabled: true }
  }
  return options
}
