import { create } from 'zustand'
import type { FileAttachment } from '../../services/chat/types.js'

export type FilePreviewTarget = Pick<FileAttachment, 'id' | 'name' | 'size' | 'mimeType'>

type FilePreviewState = {
  target: FilePreviewTarget | null
  open: (target: FilePreviewTarget) => void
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
      },
    }),
  close: () => set({ target: null }),
}))

export const openFilePreview = (file: FilePreviewTarget) => useFilePreview.getState().open(file)

export const closeFilePreview = () => useFilePreview.getState().close()
