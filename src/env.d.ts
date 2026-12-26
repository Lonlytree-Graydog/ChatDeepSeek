declare module '*.module.css' {
  const classes: Record<string, string>
  export default classes
}

declare module '*.css' {}

declare module '*.css?raw' {
  const content: string
  export default content
}

declare module '*.woff2?inline' {
  const content: string
  export default content
}

/** 公开 API 的地址，见 rspack.config.ts 的 createConfig */
declare const __API_ORIGIN__: string

type ChatDesktopAppInfo = {
  name: string
  version: string
  dataDirectory: string
  defaultDataDirectory: string
  platform: string
  arch: string
  electronVersion: string
  chromeVersion: string
}

type ChatDesktopDirectoryResult = {
  canceled: boolean
  path?: string
}

type ChatDesktopApplyResult = {
  ok: boolean
  error?: 'overlap' | 'not-empty'
  dataDirectory?: string
  willMigrate?: boolean
  unchanged?: boolean
}

interface Window {
  chatDesktop?: {
    getAppInfo(): Promise<ChatDesktopAppInfo>
    chooseDataDirectory(): Promise<ChatDesktopDirectoryResult>
    applyDataDirectory(directory: string | null): Promise<ChatDesktopApplyResult>
    restartApplication(): Promise<{ ok: boolean }>
  }
}

/** Prism 语言包通过副作用注册到全局 Prism */
declare module 'prismjs/components/*' {}

/** KaTeX 化学公式扩展通过副作用注册到 KaTeX */
declare module 'katex/contrib/mhchem' {}
