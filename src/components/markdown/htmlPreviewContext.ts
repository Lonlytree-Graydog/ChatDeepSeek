import { createContext, useContext } from 'react'

export type HtmlPreviewHandler = (id: string, code: string) => void

/**
 * 文件侧栏中的 Markdown 通过该回调打开自身的二级网页预览。
 * 普通聊天回复没有 Provider，继续使用应用右侧的全局 HTML 预览栏。
 */
export const HtmlPreviewContext = createContext<HtmlPreviewHandler | null>(null)

export const useHtmlPreviewHandler = () => useContext(HtmlPreviewContext)
