import { create } from 'zustand'
import type { Source } from '../../services/chat/view.js'

/** 右侧「搜索结果」面板：同一入口再次点击收起，换入口时替换内容 */
type SearchPanelState = {
  /** 打开面板的入口，用于判断再次点击是否收起 */
  entry: string | null
  sources: Source[]
  /** 正文引用悬停时对应的来源；只在面板打开时生效 */
  hoveredSourceUrl: string | null
}

export const useSearchPanel = create<SearchPanelState>(() => ({
  entry: null,
  sources: [],
  hoveredSourceUrl: null,
}))

export const toggleSearchPanel = (entry: string, sources: Source[]) =>
  useSearchPanel.setState((state) =>
    state.entry === entry
      ? { entry: null, sources: [], hoveredSourceUrl: null }
      : { entry, sources, hoveredSourceUrl: null }
  )

export const closeSearchPanel = () =>
  useSearchPanel.setState({ entry: null, sources: [], hoveredSourceUrl: null })

export const setHoveredSearchSource = (sourceUrl: string | null) =>
  useSearchPanel.setState((state) => {
    if (!state.entry || state.hoveredSourceUrl === sourceUrl) {
      return state
    }
    return { hoveredSourceUrl: sourceUrl }
  })
