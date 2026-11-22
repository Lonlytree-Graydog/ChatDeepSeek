import { create } from 'zustand'

type HtmlPreviewState = {
  preview: { id: string; code: string } | null
  open: (id: string, code: string) => void
  update: (id: string, code: string) => void
  close: () => void
}

export const useHtmlPreview = create<HtmlPreviewState>((set) => ({
  preview: null,
  open: (id, code) => set({ preview: { id, code } }),
  update: (id, code) =>
    set((state) => (state.preview?.id === id ? { preview: { id, code } } : state)),
  close: () => set({ preview: null }),
}))

export const openHtmlPreview = (id: string, code: string) =>
  useHtmlPreview.getState().open(id, code)

export const updateHtmlPreview = (id: string, code: string) =>
  useHtmlPreview.getState().update(id, code)

export const closeHtmlPreview = () => useHtmlPreview.getState().close()
