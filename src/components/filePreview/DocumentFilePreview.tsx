import FileViewer, { type ViewerOptions, type ViewerState } from '@file-viewer/react'
import { pdfRenderer } from '@file-viewer/renderer-pdf'
import { presentationRenderer } from '@file-viewer/renderer-presentation'
import { spreadsheetRenderer } from '@file-viewer/renderer-spreadsheet'
import { wordRenderer } from '@file-viewer/renderer-word'
import { Component, useCallback, useMemo, useState, type MouseEvent, type ReactNode } from 'react'
import type { Locale } from '../../services/settings.js'
import type { FilePreviewTarget } from './filePreviewState.js'

const viewerAsset = (path: string) => new URL(`file-viewer/${path}`, document.baseURI).href

/** 渲染器内部异常只替换预览内容，不能让整个聊天界面进入未捕获错误状态。 */
class ViewerErrorBoundary extends Component<
  { children: ReactNode; fallback: ReactNode },
  { failed: boolean }
> {
  override state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  override render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}

/**
 * 只挂载本次允许的文档引擎，不注册 CAD、电子书或任意 HTML 渲染器。
 * Worker、离线字体和转换资源全部来自应用自身；Office 内容的外链与外部资源始终阻止。
 */
export const DocumentFilePreview = ({
  blob,
  file,
  locale,
  theme,
  failedFallback,
}: {
  blob: Blob
  file: FilePreviewTarget
  locale: Locale
  theme: 'light' | 'dark'
  failedFallback: ReactNode
}) => {
  const [failed, setFailed] = useState(false)
  const previewFile = useMemo(
    () => new File([blob], file.name, { type: blob.type || file.mimeType }),
    [blob, file.mimeType, file.name]
  )
  const options = useMemo<ViewerOptions>(
    () => ({
      theme,
      locale,
      styleIsolation: 'shadow',
      rendererMode: 'replace',
      builtinRenderers: 'none',
      autoRenderers: false,
      renderers: [pdfRenderer, wordRenderer, spreadsheetRenderer, presentationRenderer],
      toolbar: {
        download: false,
        print: false,
        exportHtml: false,
        zoom: true,
        search: false,
        theme: false,
        order: ['zoom'],
        items: { 'zoom-in': true, 'zoom-out': true, 'zoom-reset': true },
        position: 'bottom-right',
      },
      beforeOperation: (context) =>
        context.operation === 'download' ||
        context.operation === 'print' ||
        context.operation === 'export-html'
          ? false
          : undefined,
      pdf: {
        streaming: false,
        disableStream: true,
        disableAutoFetch: true,
        assetBaseUrl: viewerAsset(''),
        defaultNavigationVisible: false,
        thumbnails: false,
      },
      docx: {
        worker: true,
        workerUrl: viewerAsset('vendor/docx/docx.worker.js'),
        workerJsZipUrl: viewerAsset('vendor/docx/jszip.min.js'),
        reviewMode: 'final',
        externalLinkPolicy: 'block',
        externalResourcePolicy: 'block',
      },
      spreadsheet: {
        worker: true,
        workerUrl: viewerAsset('vendor/xlsx/sheet.worker.js'),
        textEncoding: 'auto',
        requestPassword: () => null,
      },
      presentation: {
        workerUrl: viewerAsset('vendor/pptx/pptx.worker.js'),
        workerType: 'classic',
        pptWorker: true,
        pptCache: false,
        pptModuleUrl: viewerAsset('vendor/ppt/dist/pptjs.mjs'),
        pptWorkerUrl: viewerAsset('vendor/ppt/dist/pptjs.worker.js'),
      },
    }),
    [locale, theme]
  )

  const handleStateChange = useCallback((state: ViewerState) => {
    if (state.error) {
      setFailed(true)
    }
  }, [])

  // 文档里的链接不承担应用导航；只读侧栏只显示内容，不打开外部页面或替换当前应用。
  const blockDocumentLink = useCallback((event: MouseEvent<HTMLDivElement>) => {
    const anchor = event.nativeEvent
      .composedPath()
      .find((node) => node instanceof Element && node.tagName.toLowerCase() === 'a')
    if (anchor) {
      event.preventDefault()
      event.stopPropagation()
    }
  }, [])

  if (failed) {
    return failedFallback
  }

  return (
    <ViewerErrorBoundary key={file.id} fallback={failedFallback}>
      <div
        className="file-preview-engine"
        onClickCapture={blockDocumentLink}
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => event.preventDefault()}
      >
        <FileViewer
          file={previewFile}
          name={file.name}
          options={options}
          onStateChange={handleStateChange}
        />
      </div>
    </ViewerErrorBoundary>
  )
}
