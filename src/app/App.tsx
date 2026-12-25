import clsx from 'clsx'
import { useCallback, useEffect, useState, type CSSProperties } from 'react'
import { useTranslate } from '../i18n/index.js'
import { useSettings } from '../services/settings.js'
import { useIsMobile, useMobileViewport, usePreventPageScroll } from './viewport.js'
import {
  bindChatPersistence,
  initChat,
  retrySaveSessions,
  selectSession,
  useChatStore,
} from '../services/chat/store.js'
import { SearchPanel } from '../components/search/SearchPanel.js'
import { closeSearchPanel, useSearchPanel } from '../components/search/searchPanelState.js'
import { SessionView } from '../components/session/SessionView.js'
import { MobileHeader } from '../components/session/MobileHeader.js'
import { Welcome } from '../components/session/Welcome.js'
import { initApiKey, openSettings } from '../components/settings/settingsDialogState.js'
import { hasConfiguredTextChatProvider } from '../services/chat/providers.js'
import { loadSpeechRecognitionConfig } from '../services/api/speech.js'
import { checkLmStudioConnection, loadLmStudioConfig } from '../services/api/lmStudio.js'
import { checkStrataConnection, loadStrataConfig } from '../services/api/strata.js'
import { SettingsDialog } from '../components/settings/SettingsDialog.js'
import { Toast } from '../components/base/Toast.js'
import { showToast } from '../components/base/toastState.js'
import { onUploadNotice } from '../services/attachments.js'
import { Button } from '../components/base/Button.js'
import { stopReadAloud } from '../services/speech/readAloud.js'
import { CollapsedSider } from '../components/sider/CollapsedSider.js'
import { closeMobileSider } from '../components/sider/mobileSiderState.js'
import { MobileSider, Sider } from '../components/sider/Sider.js'
import { SessionSearch } from '../components/session/SessionSearch.js'
import { MediaLibrary } from '../components/media/MediaLibrary.js'
import { useMediaModeShortcut } from '../components/media/useMediaModeShortcut.js'
import { HtmlPreviewPane } from '../components/markdown/HtmlPreviewPane.js'
import { closeHtmlPreview, useHtmlPreview } from '../components/markdown/htmlPreviewState.js'
import { FilePreviewPane } from '../components/filePreview/FilePreviewPane.js'
import { closeFilePreview, useFilePreview } from '../components/filePreview/filePreviewState.js'
import { initGreeting } from '../services/greeting/engine.js'
import styles from './App.module.css'

const MIN_PREVIEW_WIDTH = 320
const MIN_CHAT_WIDTH = 280
const MAX_PREVIEW_WIDTH = 960

export const App = () => {
  const t = useTranslate()
  const isMobile = useIsMobile()
  const locale = useSettings((state) => state.locale)
  const replyAsMarkdownFile = useSettings((state) => state.replyAsMarkdownFile)
  // 移动端侧边栏以独立抽屉管理开合状态
  const siderCollapsed = useSettings((state) => state.siderCollapsed) && !isMobile
  const ready = useChatStore((state) => state.ready)
  const initError = useChatStore((state) => state.initError)
  const saveError = useChatStore((state) => Object.values(state.sessionSaveErrors).some(Boolean))
  const importingHistory = useChatStore((state) => state.importingHistory)
  const session = useChatStore((state) =>
    state.activeId !== null && Object.hasOwn(state.sessionCache, state.activeId)
      ? state.sessionCache[state.activeId]
      : undefined
  )
  const sessionLoadError = useChatStore((state) =>
    state.activeId === null ? false : state.sessionLoadErrors[state.activeId] === true
  )
  const frameRef = useMobileViewport(isMobile)
  const [previewWidth, setPreviewWidth] = useState(() =>
    Math.min(760, Math.max(MIN_PREVIEW_WIDTH, Math.round(window.innerWidth * 0.42)))
  )
  const streaming = useChatStore((state) =>
    state.activeId === null ? false : Object.hasOwn(state.streaming, state.activeId)
  )
  const activeId = useChatStore((state) => state.activeId)
  const searchOpen = useSearchPanel((state) => state.entry !== null)
  const htmlPreviewOpen = useHtmlPreview((state) => state.preview !== null)
  const filePreviewTarget = useFilePreview((state) => state.target)
  const filePreviewOpen = filePreviewTarget !== null
  const splitPreviewOpen = (htmlPreviewOpen || filePreviewOpen) && !searchOpen
  const clampPreviewWidth = useCallback(
    (width: number) => {
      const frameWidth = frameRef.current?.getBoundingClientRect().width ?? window.innerWidth
      const siderWidth = isMobile || siderCollapsed ? 0 : 261
      const maximum = Math.max(
        MIN_PREVIEW_WIDTH,
        Math.min(MAX_PREVIEW_WIDTH, frameWidth - siderWidth - MIN_CHAT_WIDTH)
      )
      return Math.min(maximum, Math.max(MIN_PREVIEW_WIDTH, Math.round(width)))
    },
    [frameRef, isMobile, siderCollapsed]
  )

  usePreventPageScroll(isMobile)
  useMediaModeShortcut()

  useEffect(() => {
    document.documentElement.lang = locale
  }, [locale])

  // 文件数、存储空间达到上限时，附件上只显示「上传失败」，原因用 toast 说明
  useEffect(() => onUploadNotice(showToast), [])
  useEffect(bindChatPersistence, [])

  // 搜索结果面板只属于当前会话
  useEffect(closeSearchPanel, [activeId])
  // HTML 预览跟随当前会话，切换会话时关闭
  useEffect(closeHtmlPreview, [activeId])
  useEffect(closeFilePreview, [activeId])
  // 搜索来源面板和 HTML 分屏共用右侧空间，同一时间只保留一个
  useEffect(() => {
    if (searchOpen) {
      closeHtmlPreview()
      closeFilePreview()
    }
  }, [searchOpen])
  useEffect(() => {
    if (filePreviewOpen) {
      closeHtmlPreview()
      closeSearchPanel()
    }
  }, [filePreviewOpen])
  useEffect(() => {
    if (htmlPreviewOpen) {
      closeFilePreview()
    }
  }, [htmlPreviewOpen])
  useEffect(() => {
    if (!replyAsMarkdownFile && filePreviewTarget?.origin === 'reply') {
      closeFilePreview()
    }
  }, [filePreviewTarget?.origin, replyAsMarkdownFile])

  useEffect(() => {
    if (!splitPreviewOpen || isMobile) {
      return
    }
    const resize = () => setPreviewWidth((width) => clampPreviewWidth(width))
    resize()
    window.addEventListener('resize', resize)
    return () => window.removeEventListener('resize', resize)
  }, [clampPreviewWidth, isMobile, siderCollapsed, splitPreviewOpen])

  const previewWidthStyle = splitPreviewOpen
    ? ({
        '--preview-pane-width': `${previewWidth}px`,
      } as CSSProperties)
    : undefined
  // 切换会话时停止朗读
  useEffect(stopReadAloud, [activeId])
  // 移动端选中会话、切换布局后收起抽屉
  useEffect(closeMobileSider, [activeId, isMobile])

  useEffect(() => {
    void initChat()
    // 每次打开都停在新对话页；两个文本供应商都不可用时才自动打开配置。
    void Promise.all([
      initApiKey(),
      loadLmStudioConfig()
        .then((config) => {
          void checkLmStudioConnection(config)
          return config
        })
        .catch(() => null),
      loadStrataConfig()
        .then((config) => {
          void checkStrataConnection(config)
          return config
        })
        .catch(() => null),
    ]).then(([apiKeyConfigured, lmStudioConfig, strataConfig]) => {
      if (
        !hasConfiguredTextChatProvider({
          apiKeyConfigured,
          lmStudioConfigured: lmStudioConfig?.configured === true,
          strataConfigured: strataConfig?.configured === true,
        })
      ) {
        openSettings('chat')
      }
    })
    void loadSpeechRecognitionConfig().catch(() => {})
    return initGreeting()
  }, [])

  return (
    <>
      <div
        ref={frameRef}
        className={clsx(styles.frame, splitPreviewOpen && styles.withPreview)}
        style={previewWidthStyle}
      >
        {isMobile ? (
          <MobileSider />
        ) : (
          <div
            className={clsx(styles.siderPane, siderCollapsed && styles.siderPaneCollapsed)}
            aria-hidden={siderCollapsed}
          >
            <Sider collapsed={siderCollapsed} />
          </div>
        )}
        <main className={styles.main}>
          {saveError ? (
            <div className={styles.saveError} role="alert">
              <span>{t('sessionSaveFailed')}</span>
              <Button
                variant="outlined"
                size="s"
                disabled={importingHistory}
                onClick={retrySaveSessions}
              >
                {t('retry')}
              </Button>
            </div>
          ) : null}
          <div className={styles.content}>
            {!isMobile ? <CollapsedSider visible={siderCollapsed} /> : null}
            {!ready || (activeId !== null && !session) ? (
              <div className={styles.loadingView}>
                {isMobile ? <MobileHeader /> : null}
                <div className={styles.loadingState} role="status" aria-live="polite">
                  <span>
                    {(!ready ? initError : sessionLoadError)
                      ? t(!ready ? 'sessionListLoadFailed' : 'sessionLoadFailed')
                      : t('sessionLoading')}
                  </span>
                  {(!ready ? initError : sessionLoadError) ? (
                    <Button
                      variant="outlined"
                      size="m"
                      onClick={() => {
                        if (!ready) {
                          void initChat()
                        } else if (activeId !== null) {
                          selectSession(activeId)
                        }
                      }}
                    >
                      {t('retry')}
                    </Button>
                  ) : null}
                </div>
              </div>
            ) : session ? (
              <SessionView
                session={session}
                streaming={streaming}
                siderCollapsed={siderCollapsed}
              />
            ) : (
              <Welcome />
            )}
          </div>
          <Toast />
        </main>
        {filePreviewOpen && !searchOpen ? (
          <FilePreviewPane onResize={(width) => setPreviewWidth(clampPreviewWidth(width))} />
        ) : htmlPreviewOpen && !searchOpen ? (
          <HtmlPreviewPane onResize={(width) => setPreviewWidth(clampPreviewWidth(width))} />
        ) : null}
        {searchOpen ? <SearchPanel /> : null}
      </div>
      <SettingsDialog />
      <MediaLibrary />
      <SessionSearch />
    </>
  )
}
