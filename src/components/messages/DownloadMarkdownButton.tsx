import { useTranslate } from '../../i18n/index.js'
import { IconDownloadOutline16 } from '../base/icons.js'
import { IconButton } from '../base/IconButton.js'

const pad = (value: number) => String(value).padStart(2, '0')

/** 使用本地时间生成文件名，避免多次下载时默认名称完全相同 */
const markdownFileName = () => {
  const now = new Date()
  const date = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`
  const time = `${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`
  return `chatdeepseek-${date}-${time}.md`
}

const downloadMarkdown = (markdown: string, fileName?: string) => {
  const url = URL.createObjectURL(new Blob([markdown], { type: 'text/markdown;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = fileName || markdownFileName()
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1_000)
}

/** 下载助手的原始 Markdown 内容，保留标题、列表、表格与代码围栏 */
export const DownloadMarkdownButton = ({
  markdown,
  fileName,
}: {
  markdown: string
  /** 文件模式已经确定显示名称时沿用同一名称；普通回复继续使用带时间的内置名称 */
  fileName?: string
}) => {
  const t = useTranslate()
  return (
    <IconButton
      icon={<IconDownloadOutline16 />}
      tooltip={t('downloadMarkdown')}
      tooltipPlacement="bottom"
      onClick={() => downloadMarkdown(markdown, fileName)}
    />
  )
}
