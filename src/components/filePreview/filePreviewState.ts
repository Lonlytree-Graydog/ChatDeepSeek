import { create } from 'zustand'
import type { Source } from '../../services/chat/view.js'
import type { FileAttachment } from '../../services/chat/types.js'

export type FilePreviewTarget = Pick<FileAttachment, 'id' | 'name' | 'size' | 'mimeType'> & {
  origin?: 'attachment' | 'reply'
  /** 助手回复是临时文件：保留 Markdown 原文及当次生成时的引用映射，不进入附件存储。 */
  markdown?: {
    content: string
    sources?: Source[]
  }
}

type FilePreviewState = {
  target: FilePreviewTarget | null
  open: (target: FilePreviewTarget) => void
  renameReply: (id: string, name: string) => void
  close: () => void
}

/** 只保留当前选中的附件；预览不是聊天数据，切换会话或关闭应用后无需恢复。 */
export const useFilePreview = create<FilePreviewState>((set) => ({
  target: null,
  open: (file) =>
    set({
      target: {
        id: file.id,
        name: file.name,
        size: file.size,
        mimeType: file.mimeType,
        origin: file.origin ?? 'attachment',
        markdown: file.markdown,
      },
    }),
  renameReply: (id, name) =>
    set((state) =>
      state.target?.id === id && state.target.origin === 'reply'
        ? { target: { ...state.target, name } }
        : state
    ),
  close: () => set({ target: null }),
}))

export const openFilePreview = (file: FilePreviewTarget) => useFilePreview.getState().open(file)

export const openReplyFilePreview = (file: FilePreviewTarget) =>
  useFilePreview.getState().open({ ...file, origin: 'reply' })

export const updateReplyFilePreviewName = (id: string, name: string) =>
  useFilePreview.getState().renameReply(id, name)

export const closeFilePreview = () => useFilePreview.getState().close()
