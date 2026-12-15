/** 虚拟回复文件只用于显示和预览，不写入本地存储；文件名使用可安全展示的本地时间。 */
export const formatReplyFileTimestamp = (createdAt: number) => {
  const date = new Date(createdAt)
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}-${pad(date.getMinutes())}`
}

export const markdownByteLength = (content: string) => new TextEncoder().encode(content).byteLength
