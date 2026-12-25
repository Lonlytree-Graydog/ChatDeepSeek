import clsx from 'clsx'
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import {
  IconContextOutline16,
  IconChevronDownOutline14,
  IconDarkOutline16,
  IconDataOutline16,
  IconDownloadOutline16,
  IconFollowsystemOutline16,
  IconHelpOutline16,
  IconInfoOutline16,
  IconKeyboardOutline16,
  IconLightOutline16,
  IconImageOutline16,
  IconMicOutline16,
  IconRefreshOutline16,
  IconSettingsOutline16,
  IconThinkOutline16,
  IconUploadOutline14,
} from '../base/icons.js'
import {
  BackupError,
  clearHistory,
  exportHistory,
  importHistory,
} from '../../services/chat/backup.js'
import { useIsMobile } from '../../app/viewport.js'
import { useChatStore } from '../../services/chat/store.js'
import { desktopBridge, type DesktopAppInfo } from '../../services/desktop.js'
import { regionCodes, getRegionName, provinces } from '../../services/location.js'
import {
  isChineseBrowser,
  setAiGreetingEnabled,
  setCollapseThinkingProcess,
  setContextRingShowsValue,
  setDeepSeekProSwitchNoticeEnabled,
  setDocumentParseMode,
  setGlobalChatPrompt,
  setMediaLabelsExpanded,
  setModelReplyFileName,
  setReplyAsMarkdownFile,
  setLocale,
  setLocation,
  setThemePreference,
  setTtsVoice,
  useSettings,
  type DocumentParseMode,
  type ThemePreference,
} from '../../services/settings.js'
import { MAX_GLOBAL_CHAT_PROMPT_LENGTH } from '../../services/chat/systemPrompt.js'
import { regenerateGreeting } from '../../services/greeting/engine.js'
import { getGreetingSource, isGreetingSourceAvailable } from '../../services/greeting/core.js'
import { useTranslate, type TranslationKey, type TranslationMessage } from '../../i18n/index.js'
import { Button } from '../base/Button.js'
import { IconButton } from '../base/IconButton.js'
import { Modal } from '../base/Modal.js'
import { Select } from '../base/Select.js'
import { Switch } from '../base/Switch.js'
import { showToast } from '../base/toastState.js'
import { ApiKeyConfirm, ApiKeyField, useApiKeyEditor } from './ApiKeyField.js'
import { DeepSeekBalancePanel } from './DeepSeekBalancePanel.js'
import { MediaProviderSettings } from './MediaProviderSettings.js'
import { LmStudioSettings } from './LmStudioSettings.js'
import { StrataSettings } from './StrataSettings.js'
import { SettingsCollapsibleRegion } from './SettingsCollapsibleRegion.js'
import { SpeechRecognitionSettings } from './SpeechRecognitionSettings.js'
import { useMediaProviders } from '../../services/api/media.js'
import { useSpeechRecognitionConfig } from '../../services/api/speech.js'
import { useLmStudioConfig } from '../../services/api/lmStudio.js'
import { useStrataConfig } from '../../services/api/strata.js'
import { HelpSettings } from './HelpSettings.js'
import { ShortcutSettings } from './ShortcutSettings.js'
import { ContextSettings } from '../context/ContextSettings.js'
import {
  closeSettings,
  setChatSettingsArea,
  useSettingsDialog,
  type ChatSettingsArea,
  type SettingsSection,
} from './settingsDialogState.js'
import styles from './Settings.module.css'

/**
 * 设置弹窗：外观、模型、快捷键、上下文、数据、帮助与关于。
 * 桌面端为居中弹窗、左侧导航；移动端为底部弹层、导航横排在内容上方
 */
export const SettingsDialog = () => {
  const open = useSettingsDialog((state) => state.open)
  return open ? <SettingsContent /> : null
}

const sections: { value: SettingsSection; label: TranslationKey; icon: ReactNode }[] = [
  {
    value: 'appearance',
    label: 'settingDialogAsideAppearanceOptionLabel',
    icon: <IconSettingsOutline16 />,
  },
  {
    value: 'chat',
    label: 'settingDialogAsideChatOptionLabel',
    icon: <IconThinkOutline16 />,
  },
  {
    value: 'shortcuts',
    label: 'settingDialogAsideShortcutsOptionLabel',
    icon: <IconKeyboardOutline16 />,
  },
  {
    value: 'context',
    label: 'settingDialogAsideContextOptionLabel',
    icon: <IconContextOutline16 />,
  },
  { value: 'data', label: 'settingDialogAsideDataOptionLabel', icon: <IconDataOutline16 /> },
  { value: 'help', label: 'settingDialogAsideHelpOptionLabel', icon: <IconHelpOutline16 /> },
  { value: 'about', label: 'settingDialogAsideAboutOptionLabel', icon: <IconInfoOutline16 /> },
]

const SettingsContent = () => {
  const t = useTranslate()
  const isMobile = useIsMobile()
  // 打开时按调用方指定的分组选中，之后在弹窗内切换
  const [section, setSection] = useState(() => useSettingsDialog.getState().section)
  // 切换分组不丢失正在输入的 API Key 与导入状态
  const apiKeyEditor = useApiKeyEditor()
  const historyImport = useHistoryImport()
  const historyDelete = useHistoryDelete()
  const replacingHistory = useChatStore((state) => state.importingHistory)
  const historyBusy = historyImport.busy || historyDelete.busy || replacingHistory
  return (
    <>
      <Modal
        title={t('settings')}
        closable
        closeOnEscape={false}
        closeOnBackdrop={false}
        className={styles.dialog}
        mainClassName={styles.dialogMain}
        onClose={() => {
          if (!historyDelete.busy) {
            closeSettings()
          }
        }}
      >
        <div role="tablist" className={styles.navigation}>
          {sections.map((item) => (
            <button
              key={item.value}
              type="button"
              role="tab"
              aria-selected={section === item.value}
              className={clsx(styles.navItem, section === item.value && styles.navItemActive)}
              onClick={() => setSection(item.value)}
            >
              {item.icon}
              {t(item.label)}
            </button>
          ))}
        </div>
        <div role="tabpanel" className={styles.content}>
          {section === 'appearance' ? (
            <>
              <ThemeSetting />
              <LocaleSetting />
              <TtsVoiceSetting />
              <ContextRingSetting />
              <MediaLibraryLabelsSetting />
              <CollapseThinkingProcessSetting />
              <ReplyAsMarkdownFileSetting />
            </>
          ) : section === 'chat' ? (
            <ChatSettingsWorkspace apiKeyEditor={apiKeyEditor} isMobile={isMobile} />
          ) : section === 'context' ? (
            <ContextSettings />
          ) : section === 'shortcuts' ? (
            <ShortcutSettings />
          ) : section === 'data' ? (
            <>
              <DataLocationSetting />
              <ImportHistory historyImport={historyImport} disabled={historyBusy} />
              <ExportHistory disabled={historyBusy} />
              <SettingCell
                label={t('deleteAllSessions')}
                status={null}
                action={
                  <Button
                    variant="dangerOutlined"
                    size="m"
                    className={styles.cellButton}
                    disabled={historyBusy}
                    onClick={historyDelete.open}
                  >
                    {t('delete')}
                  </Button>
                }
              />
            </>
          ) : section === 'help' ? (
            <HelpSettings />
          ) : (
            <AboutSettings />
          )}
        </div>
      </Modal>
      {historyImport.file ? <ImportConfirm historyImport={historyImport} /> : null}
      {historyDelete.opened ? <DeleteAllConfirm historyDelete={historyDelete} /> : null}
    </>
  )
}

const ChatSettingsWorkspace = ({
  apiKeyEditor,
  isMobile,
}: {
  apiKeyEditor: ReturnType<typeof useApiKeyEditor>
  isMobile: boolean
}) => {
  const t = useTranslate()
  const area = useSettingsDialog((state) => state.chatArea)
  const apiKeyConfigured = useSettings((state) => state.apiKeyConfigured)
  const lmStudioConfigured = useLmStudioConfig((state) => state.config.configured)
  const strataConfigured = useStrataConfig((state) => state.config.configured)
  const speechProvider = useSpeechRecognitionConfig((state) => state.config.provider)
  const mediaProviders = useMediaProviders((state) => state.providers)
  const mediaLoading = useMediaProviders((state) => state.loading)
  const workspaceRef = useRef<HTMLDivElement>(null)
  const tabsRef = useRef<(HTMLButtonElement | null)[]>([])
  const [openGroups, setOpenGroups] = useState({
    deepseek: false,
    lmStudio: false,
    strata: false,
    shared: false,
  })

  const toggleGroup = (group: keyof typeof openGroups) => {
    setOpenGroups((current) => ({ ...current, [group]: !current[group] }))
  }

  const tabs: {
    value: ChatSettingsArea
    label: string
    status: string
    tone: 'neutral' | 'ready' | 'needs'
    icon: ReactNode
  }[] = [
    {
      value: 'conversation',
      label: t('settingsChatTabConversation'),
      status:
        apiKeyConfigured || lmStudioConfigured || strataConfigured
          ? t('settingsChatTabConversationReady', {
              providers: [
                apiKeyConfigured ? 'DeepSeek' : '',
                lmStudioConfigured ? 'LM Studio' : '',
                strataConfigured ? 'Strata' : '',
              ]
                .filter(Boolean)
                .join(' + '),
            })
          : t('settingsChatTabConversationNeedsProvider'),
      tone: apiKeyConfigured || lmStudioConfigured || strataConfigured ? 'ready' : 'needs',
      icon: <IconThinkOutline16 />,
    },
    {
      value: 'speech',
      label: t('speechRecognitionTitle'),
      status: t(
        speechProvider === 'capsWriter'
          ? 'settingsChatTabSpeechCapsWriter'
          : speechProvider === 'openAICompatible'
            ? 'settingsChatTabSpeechOpenAICompatible'
            : 'settingsChatTabSpeechDeepSeek'
      ),
      tone: 'neutral',
      icon: <IconMicOutline16 />,
    },
    {
      value: 'media',
      label: t('settingsChatTabMedia'),
      status: mediaLoading
        ? t('settingsChatTabMediaLoading')
        : mediaProviders.length > 0
          ? t('settingsChatTabMediaCount', { count: mediaProviders.length })
          : t('settingsChatTabMediaEmpty'),
      tone: mediaProviders.length > 0 ? 'ready' : 'neutral',
      icon: <IconImageOutline16 />,
    },
  ]

  const selectArea = (next: ChatSettingsArea) => {
    setChatSettingsArea(next)
    requestAnimationFrame(() => {
      workspaceRef.current?.scrollIntoView({ block: 'start' })
    })
  }

  const onTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let next: number | null = null
    if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      next = (index + tabs.length - 1) % tabs.length
    } else if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      next = (index + 1) % tabs.length
    } else if (event.key === 'Home') {
      next = 0
    } else if (event.key === 'End') {
      next = tabs.length - 1
    }
    if (next === null) {
      return
    }
    event.preventDefault()
    selectArea(tabs[next].value)
    tabsRef.current[next]?.focus()
  }

  return (
    <div ref={workspaceRef} className={styles.modelWorkspace}>
      <div
        role="tablist"
        className={styles.modelWorkspaceTabs}
        aria-label={t('settingDialogAsideChatOptionLabel')}
      >
        {tabs.map((tab, index) => (
          <button
            key={tab.value}
            ref={(element) => {
              tabsRef.current[index] = element
            }}
            type="button"
            role="tab"
            id={`chat-settings-tab-${tab.value}`}
            aria-controls={`chat-settings-pane-${tab.value}`}
            aria-selected={area === tab.value}
            tabIndex={area === tab.value ? 0 : -1}
            className={clsx(
              styles.modelWorkspaceTab,
              area === tab.value && styles.modelWorkspaceTabActive
            )}
            onClick={() => selectArea(tab.value)}
            onKeyDown={(event) => onTabKeyDown(event, index)}
          >
            <span className={styles.modelWorkspaceTabIcon}>{tab.icon}</span>
            <span className={styles.modelWorkspaceTabText}>
              <strong>{tab.label}</strong>
              <span data-tone={tab.tone}>{tab.status}</span>
            </span>
          </button>
        ))}
      </div>

      <div
        role="tabpanel"
        id="chat-settings-pane-conversation"
        aria-labelledby="chat-settings-tab-conversation"
        hidden={area !== 'conversation'}
        className={styles.modelWorkspacePane}
      >
        <section className={styles.settingsGroup} aria-labelledby="settings-text-chat-title">
          <button
            type="button"
            className={styles.settingsGroupToggle}
            aria-expanded={openGroups.deepseek}
            aria-controls="settings-deepseek-content"
            onClick={() => toggleGroup('deepseek')}
          >
            <span className={styles.settingsGroupText}>
              <span id="settings-text-chat-title" className={styles.settingsGroupTitle}>
                {t('settingsTextChatTitle')}
              </span>
              <span className={styles.settingsGroupDescription}>
                {t('settingsTextChatDescription')}
              </span>
            </span>
            <span className={styles.settingsProviderBadge}>
              <span>{t('mediaProviderLabel')}</span>
              <strong>DeepSeek</strong>
            </span>
            <span
              className={clsx(
                styles.settingsCollapseIcon,
                openGroups.deepseek && styles.settingsCollapseIconOpen
              )}
              aria-hidden="true"
            >
              <IconChevronDownOutline14 />
            </span>
          </button>
          <SettingsCollapsibleRegion id="settings-deepseek-content" expanded={openGroups.deepseek}>
            <ApiKeyField editor={apiKeyEditor} />
            {isMobile ? <ApiKeyConfirm editor={apiKeyEditor} /> : null}
            <DeepSeekBalancePanel
              configured={apiKeyConfigured}
              expanded={openGroups.deepseek}
              keyRevision={apiKeyEditor.revision}
            />
            <DocumentParseModeSetting />
          </SettingsCollapsibleRegion>
        </section>
        <LmStudioSettings expanded={openGroups.lmStudio} onToggle={() => toggleGroup('lmStudio')} />
        <StrataSettings expanded={openGroups.strata} onToggle={() => toggleGroup('strata')} />
        <section
          className={clsx(styles.settingsGroup, styles.modelWorkspaceSubsection)}
          aria-labelledby="settings-conversation-behavior-title"
        >
          <button
            type="button"
            className={styles.settingsGroupToggle}
            aria-expanded={openGroups.shared}
            aria-controls="settings-shared-content"
            onClick={() => toggleGroup('shared')}
          >
            <span className={styles.settingsGroupText}>
              <span id="settings-conversation-behavior-title" className={styles.settingsGroupTitle}>
                {t('settingsConversationBehaviorTitle')}
              </span>
              <span className={styles.settingsGroupDescription}>
                {t('settingsConversationBehaviorDescription')}
              </span>
            </span>
            <span
              className={clsx(
                styles.settingsCollapseIcon,
                openGroups.shared && styles.settingsCollapseIconOpen
              )}
              aria-hidden="true"
            >
              <IconChevronDownOutline14 />
            </span>
          </button>
          <SettingsCollapsibleRegion id="settings-shared-content" expanded={openGroups.shared}>
            <AiGreetingSetting />
            <GlobalChatPromptSetting />
            <ModelReplyFileNameSetting />
            <DeepSeekProSwitchNoticeSetting />
            <LocationSetting />
          </SettingsCollapsibleRegion>
        </section>
      </div>
      <div
        role="tabpanel"
        id="chat-settings-pane-speech"
        aria-labelledby="chat-settings-tab-speech"
        hidden={area !== 'speech'}
        className={styles.modelWorkspacePane}
      >
        <SpeechRecognitionSettings />
      </div>
      <div
        role="tabpanel"
        id="chat-settings-pane-media"
        aria-labelledby="chat-settings-tab-media"
        hidden={area !== 'media'}
        className={styles.modelWorkspacePane}
      >
        <MediaProviderSettings />
      </div>
    </div>
  )
}

/** 删除确认保留在设置之上；失败可重试，成功只关闭确认弹窗。 */
const DeleteAllConfirm = ({
  historyDelete,
}: {
  historyDelete: ReturnType<typeof useHistoryDelete>
}) => {
  const t = useTranslate()
  return (
    <Modal
      title={t('deleteAllSessionsModalTitle')}
      className={styles.deleteConfirm}
      onClose={historyDelete.cancel}
      footer={
        <div className={styles.deleteActions} aria-busy={historyDelete.busy}>
          <Button
            variant="outlined"
            autoFocus
            disabled={historyDelete.busy}
            onClick={historyDelete.cancel}
          >
            {t('cancel')}
          </Button>
          <Button
            variant="danger"
            disabled={historyDelete.busy}
            onClick={() => void historyDelete.confirm()}
          >
            {t(historyDelete.busy ? 'historyDeleting' : 'deleteAllSessions')}
          </Button>
        </div>
      }
    >
      {t('deleteAllSessionsModalDescription')}
    </Modal>
  )
}

const useHistoryDelete = () => {
  const [opened, setOpened] = useState(false)
  const [busy, setBusy] = useState(false)
  const deleting = useRef(false)

  const confirm = async () => {
    if (deleting.current) {
      return
    }
    deleting.current = true
    setBusy(true)
    try {
      await clearHistory()
      setOpened(false)
      showToast({ key: 'historyDeleted' })
    } catch {
      showToast({ key: 'historyDeleteFailed', type: 'error' })
    } finally {
      deleting.current = false
      setBusy(false)
    }
  }

  return {
    opened,
    busy,
    open: () => setOpened(true),
    cancel: () => {
      if (!deleting.current) {
        setOpened(false)
      }
    },
    confirm,
  }
}

const LocationSetting = () => {
  const t = useTranslate()
  const locale = useSettings((state) => state.locale)
  const location = useSettings((state) => state.location)
  const province =
    location?.region === 'CN'
      ? provinces.find((item) => item.code === location.province)
      : undefined

  return (
    <SettingCell
      label={t('settingsLocation')}
      status={null}
      className={styles.locationCell}
      action={
        <div className={styles.locationSelectors}>
          {isChineseBrowser() ? (
            <>
              <Select
                ariaLabel={t('settingsLocationProvince')}
                className={styles.provinceSelect}
                value={province?.code ?? ''}
                placeholder={t('settingsLocationProvince')}
                options={provinces.map((item) => ({ value: item.code, label: item.name }))}
                onChange={(value) => {
                  if (value !== province?.code) {
                    setLocation({ region: 'CN', province: value })
                  }
                }}
              />
              <Select
                ariaLabel={t('settingsLocationCity')}
                className={styles.citySelect}
                value={province ? (location?.city ?? '') : ''}
                disabled={!province?.cities.length}
                placeholder={t('settingsLocationCity')}
                options={
                  province?.cities.map((item) => ({ value: item.code, label: item.name })) ?? []
                }
                onChange={(value) => {
                  if (province) {
                    setLocation({ region: 'CN', province: province.code, city: value })
                  }
                }}
              />
            </>
          ) : (
            <Select
              ariaLabel={t('settingsLocationRegion')}
              className={styles.regionSelect}
              value={location?.region ?? ''}
              placeholder={t('settingsLocationRegion')}
              options={regionCodes
                .map((code) => ({ value: code, label: getRegionName(code, locale) }))
                .sort((a, b) => a.label.localeCompare(b.label, locale))}
              onChange={(value) => setLocation({ region: value })}
            />
          )}
        </div>
      }
    />
  )
}

const LocaleSetting = () => {
  const t = useTranslate()
  const locale = useSettings((state) => state.locale)
  return (
    <SettingCell
      label={t('settingsLocalePreference')}
      status={null}
      action={
        <Select
          ariaLabel={t('settingsLocalePreference')}
          value={locale}
          options={[
            { value: 'zh-CN', label: t('settingsLocaleZhCN'), lang: 'zh-CN' },
            { value: 'en-US', label: t('settingsLocaleEnUS'), lang: 'en' },
          ]}
          onChange={setLocale}
        />
      }
    />
  )
}

/** 朗读音色：stella（海星，女声）/ tide（暗潮，男声） */
const TtsVoiceSetting = () => {
  const t = useTranslate()
  const ttsVoice = useSettings((state) => state.ttsVoice)
  return (
    <SettingCell
      label={t('settingsTtsVoice')}
      status={null}
      action={
        <Select
          ariaLabel={t('settingsTtsVoice')}
          value={ttsVoice}
          options={[
            { value: 'stella', label: t('settingsTtsVoiceStella') },
            { value: 'tide', label: t('settingsTtsVoiceTide') },
          ]}
          onChange={setTtsVoice}
        />
      }
    />
  )
}

const ContextRingSetting = () => {
  const t = useTranslate()
  const showsValue = useSettings((state) => state.contextRingShowsValue)
  return (
    <SettingCell
      label={t('settingsContextRing')}
      description={t('settingsContextRingDescription')}
      status={null}
      action={
        <Select
          ariaLabel={t('settingsContextRing')}
          value={showsValue ? 'value' : 'ring'}
          options={[
            { value: 'value', label: t('settingsContextRingValue') },
            { value: 'ring', label: t('settingsContextRingCompact') },
          ]}
          onChange={(value) => setContextRingShowsValue(value === 'value')}
        />
      }
    />
  )
}

const MediaLibraryLabelsSetting = () => {
  const t = useTranslate()
  const labelsExpanded = useSettings((state) => state.mediaLabelsExpanded)
  return (
    <SettingCell
      label={t('mediaLibraryLabels')}
      description={t('mediaLibraryLabelsDescription')}
      status={null}
      action={
        <Select
          value={labelsExpanded ? 'expanded' : 'compact'}
          ariaLabel={t('mediaLibraryLabels')}
          options={[
            { value: 'compact', label: t('mediaLibraryLabelsCompact') },
            { value: 'expanded', label: t('mediaLibraryLabelsExpanded') },
          ]}
          onChange={(value) => setMediaLabelsExpanded(value === 'expanded')}
        />
      }
    />
  )
}

const CollapseThinkingProcessSetting = () => {
  const t = useTranslate()
  const enabled = useSettings((state) => state.collapseThinkingProcess)
  return (
    <SettingCell
      className={styles.switchCell}
      label={t('settingsCollapseThinkingProcess')}
      description={t('settingsCollapseThinkingProcessDescription')}
      status={null}
      action={
        <div className={styles.switchField}>
          <Switch
            checked={enabled}
            ariaLabel={t('settingsCollapseThinkingProcess')}
            onChange={setCollapseThinkingProcess}
          />
        </div>
      }
    />
  )
}

const ReplyAsMarkdownFileSetting = () => {
  const t = useTranslate()
  const enabled = useSettings((state) => state.replyAsMarkdownFile)
  return (
    <SettingCell
      className={styles.switchCell}
      label={t('settingsReplyAsMarkdownFile')}
      description={t('settingsReplyAsMarkdownFileDescription')}
      status={null}
      action={
        <div className={styles.switchField}>
          <Switch
            checked={enabled}
            ariaLabel={t('settingsReplyAsMarkdownFile')}
            onChange={setReplyAsMarkdownFile}
          />
        </div>
      }
    />
  )
}

const AiGreetingSetting = () => {
  const t = useTranslate()
  const enabled = useSettings((state) => state.aiGreetingEnabled)
  const apiKeyConfigured = useSettings((state) => state.apiKeyConfigured)
  const chatTarget = useChatStore((state) => state.newChatTarget)
  const lmStudioConfig = useLmStudioConfig((state) => state.config)
  const strataConfig = useStrataConfig((state) => state.config)
  const source = getGreetingSource(chatTarget)
  const sourceAvailable = isGreetingSourceAvailable(source, {
    apiKeyConfigured,
    lmStudioConfigured: lmStudioConfig.configured,
    lmStudioModels: lmStudioConfig.models.map((profile) => profile.model),
    strataConfigured: strataConfig.configured,
    strataModels: strataConfig.models.map((profile) => profile.model),
  })
  const [confirming, setConfirming] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const refreshTooltip = refreshing
    ? t('settingsAiGreetingRefreshing')
    : !enabled
      ? t('settingsAiGreetingRefreshEnable')
      : !sourceAvailable
        ? t(
            chatTarget.provider === 'lmStudio' || chatTarget.provider === 'strata'
              ? 'settingsAiGreetingRefreshNeedsLocalModel'
              : 'settingsAiGreetingRefreshNeedsKey'
          )
        : t('settingsAiGreetingRefresh')

  const refresh = async () => {
    if (refreshing || !enabled || !sourceAvailable) {
      return
    }
    setRefreshing(true)
    const generated = await regenerateGreeting()
    setRefreshing(false)
    showToast({
      key: generated ? 'settingsAiGreetingRefreshed' : 'settingsAiGreetingRefreshFailed',
      type: generated ? undefined : 'error',
    })
  }

  return (
    <>
      <SettingCell
        className={styles.switchCell}
        label={t('settingsAiGreeting')}
        labelTrailing={
          <IconButton
            size="xs"
            className={clsx(styles.greetingRefresh, refreshing && styles.greetingRefreshSpinning)}
            icon={<IconRefreshOutline16 />}
            tooltip={refreshTooltip}
            disabled={!enabled || !sourceAvailable || refreshing}
            onClick={() => void refresh()}
          />
        }
        description={t('settingsAiGreetingDescription')}
        status={null}
        action={
          <div className={styles.switchField}>
            <Switch
              checked={enabled}
              ariaLabel={t('settingsAiGreeting')}
              onChange={(checked) => {
                if (checked) {
                  setConfirming(true)
                } else {
                  setAiGreetingEnabled(false)
                }
              }}
            />
          </div>
        }
      />
      {confirming ? (
        <Modal
          title={t('settingsAiGreetingConfirmTitle')}
          onClose={() => setConfirming(false)}
          footer={
            <>
              <Button variant="outlined" size="m" onClick={() => setConfirming(false)}>
                {t('cancel')}
              </Button>
              <Button
                size="m"
                onClick={() => {
                  setConfirming(false)
                  setAiGreetingEnabled(true)
                }}
              >
                {t('confirm')}
              </Button>
            </>
          }
        >
          <p className={styles.confirmDescription}>{t('settingsAiGreetingConfirmDescription')}</p>
        </Modal>
      ) : null}
    </>
  )
}

const DeepSeekProSwitchNoticeSetting = () => {
  const t = useTranslate()
  const enabled = useSettings((state) => state.deepSeekProSwitchNoticeEnabled)
  return (
    <SettingCell
      className={styles.switchCell}
      label={t('settingsDeepSeekProSwitchNotice')}
      description={t('settingsDeepSeekProSwitchNoticeDescription')}
      status={null}
      action={
        <div className={styles.switchField}>
          <Switch
            checked={enabled}
            ariaLabel={t('settingsDeepSeekProSwitchNotice')}
            onChange={setDeepSeekProSwitchNoticeEnabled}
          />
        </div>
      }
    />
  )
}

const ModelReplyFileNameSetting = () => {
  const t = useTranslate()
  const enabled = useSettings((state) => state.modelReplyFileName)
  const [confirming, setConfirming] = useState(false)
  return (
    <>
      <SettingCell
        className={styles.switchCell}
        label={t('settingsModelReplyFileName')}
        description={t('settingsModelReplyFileNameDescription')}
        status={null}
        action={
          <div className={styles.switchField}>
            <Switch
              checked={enabled}
              ariaLabel={t('settingsModelReplyFileName')}
              onChange={(checked) => {
                if (checked) {
                  setConfirming(true)
                } else {
                  setModelReplyFileName(false)
                }
              }}
            />
          </div>
        }
      />
      {confirming ? (
        <Modal
          title={t('settingsModelReplyFileNameConfirmTitle')}
          onClose={() => setConfirming(false)}
          footer={
            <>
              <Button variant="outlined" size="m" onClick={() => setConfirming(false)}>
                {t('cancel')}
              </Button>
              <Button
                size="m"
                onClick={() => {
                  setConfirming(false)
                  setModelReplyFileName(true)
                }}
              >
                {t('confirm')}
              </Button>
            </>
          }
        >
          <p className={styles.confirmDescription}>
            {t('settingsModelReplyFileNameConfirmDescription')}
          </p>
        </Modal>
      ) : null}
    </>
  )
}

const GlobalChatPromptSetting = () => {
  const t = useTranslate()
  const prompt = useSettings((state) => state.globalChatPrompt)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(prompt)
  const summary = prompt.replace(/\s+/g, ' ').trim()

  const openEditor = () => {
    setDraft(prompt)
    setEditing(true)
  }

  return (
    <>
      <SettingCell
        className={styles.promptCell}
        label={t('settingsGlobalChatPrompt')}
        description={t('settingsGlobalChatPromptDescription')}
        status={null}
        action={
          <div className={styles.promptAction}>
            <span
              className={clsx(styles.promptSummary, !summary && styles.promptSummaryEmpty)}
              title={summary || undefined}
            >
              {summary || t('settingsGlobalChatPromptEmpty')}
            </span>
            <Button
              variant="outlined"
              size="m"
              className={styles.promptEditButton}
              onClick={openEditor}
            >
              {t('edit')}
            </Button>
          </div>
        }
      />
      {editing ? (
        <Modal
          title={t('settingsGlobalChatPromptEditTitle')}
          closable
          className={styles.promptDialog}
          mainClassName={styles.promptDialogBody}
          onClose={() => setEditing(false)}
          footer={
            <>
              <Button variant="outlined" size="m" onClick={() => setEditing(false)}>
                {t('cancel')}
              </Button>
              <Button
                size="m"
                onClick={() => {
                  setGlobalChatPrompt(draft)
                  setEditing(false)
                }}
              >
                {t('save')}
              </Button>
            </>
          }
        >
          <p className={styles.promptDialogDescription}>
            {t('settingsGlobalChatPromptDescription')}
          </p>
          <textarea
            className={styles.promptInput}
            aria-label={t('settingsGlobalChatPrompt')}
            placeholder={t('settingsGlobalChatPromptPlaceholder')}
            maxLength={MAX_GLOBAL_CHAT_PROMPT_LENGTH}
            spellCheck={false}
            value={draft}
            autoFocus
            onChange={(event) => setDraft(event.target.value)}
          />
          <span className={styles.promptCount} aria-hidden="true">
            {t('settingsGlobalChatPromptCount', {
              count: draft.length,
              max: MAX_GLOBAL_CHAT_PROMPT_LENGTH,
            })}
          </span>
        </Modal>
      ) : null}
    </>
  )
}

/** 文档上传时由 Files API 使用的云端解析方式 */
const DocumentParseModeSetting = () => {
  const t = useTranslate()
  const documentParseMode = useSettings((state) => state.documentParseMode)
  return (
    <SettingCell
      label={t('settingsDocumentParseMode')}
      description={t('settingsDocumentParseModeDescription')}
      status={null}
      action={
        <Select
          ariaLabel={t('settingsDocumentParseMode')}
          value={documentParseMode}
          options={[
            { value: 'text_recognition', label: t('settingsDocumentParseText') },
            { value: 'rich_layout_recognition', label: t('settingsDocumentParseRich') },
          ]}
          onChange={(value) => setDocumentParseMode(value as DocumentParseMode)}
        />
      }
    />
  )
}

type PendingDataDirectory = {
  path: string
  request: string | null
}

const DataLocationSetting = () => {
  const t = useTranslate()
  const bridge = desktopBridge()
  const [info, setInfo] = useState<DesktopAppInfo | null>(null)
  const [pending, setPending] = useState<PendingDataDirectory | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<TranslationKey | null>(null)
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    if (!bridge) {
      return
    }
    let cancelled = false
    void bridge
      .getAppInfo()
      .then((value) => {
        if (!cancelled) {
          setInfo(value)
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError('settingsDataLocationReadFailed')
        }
      })
    return () => {
      cancelled = true
    }
  }, [bridge])

  const chooseDirectory = async () => {
    if (!bridge || busy) {
      return
    }
    setBusy(true)
    setError(null)
    setSaved(false)
    try {
      const result = await bridge.chooseDataDirectory()
      if (!result.canceled && result.path) {
        if (result.path === info?.dataDirectory) {
          setSaved(true)
          return
        }
        setPending({
          path: result.path,
          request: result.path === info?.defaultDataDirectory ? null : result.path,
        })
      }
    } catch {
      setError('settingsDataLocationChangeFailed')
    } finally {
      setBusy(false)
    }
  }

  const useDefaultDirectory = () => {
    if (!info || info.dataDirectory === info.defaultDataDirectory) {
      return
    }
    setError(null)
    setSaved(false)
    setPending({ path: info.defaultDataDirectory, request: null })
  }

  const applyDirectory = async () => {
    if (!bridge || !pending || busy) {
      return
    }
    setBusy(true)
    setError(null)
    setSaved(false)
    let result: ChatDesktopApplyResult
    try {
      result = await bridge.applyDataDirectory(pending.request)
    } catch {
      setError('settingsDataLocationChangeFailed')
      setBusy(false)
      return
    }
    if (!result.ok) {
      setError(
        result.error === 'overlap'
          ? 'settingsDataLocationOverlap'
          : result.error === 'not-empty'
            ? 'settingsDataLocationNotEmpty'
            : 'settingsDataLocationChangeFailed'
      )
      setBusy(false)
      return
    }

    setPending(null)
    setSaved(true)
    if (result.unchanged) {
      setBusy(false)
      return
    }
    try {
      await bridge.restartApplication()
    } catch {
      setError('settingsDataLocationRestartFailed')
    } finally {
      setBusy(false)
    }
  }

  const currentPath = info?.dataDirectory
  const status = error
    ? t(error)
    : saved
      ? t('settingsDataLocationRestart')
      : bridge
        ? t('settingsDataLocationDescription')
        : t('settingsDataLocationBrowser')

  return (
    <>
      <div className={clsx(styles.cell, styles.row, styles.dataLocationCell)}>
        <div className={styles.text}>
          <div className={styles.label}>{t('settingsDataLocation')}</div>
          <div className={clsx(styles.description, error && styles.error)}>{status}</div>
          {currentPath ? (
            <code className={styles.dataPath} title={currentPath}>
              {currentPath}
            </code>
          ) : null}
        </div>
        <div className={styles.dataLocationActions}>
          <Button
            variant="outlined"
            size="m"
            disabled={!bridge || busy}
            onClick={() => void chooseDirectory()}
          >
            {t('settingsDataLocationChange')}
          </Button>
          {info && currentPath !== info.defaultDataDirectory ? (
            <Button variant="outlined" size="m" disabled={busy} onClick={useDefaultDirectory}>
              {t('settingsDataLocationDefault')}
            </Button>
          ) : null}
        </div>
      </div>
      {pending ? (
        <Modal
          title={t('settingsDataLocationRestartTitle')}
          onClose={() => {
            if (!busy) {
              setPending(null)
            }
          }}
          footer={
            <>
              <Button variant="outlined" disabled={busy} onClick={() => setPending(null)}>
                {t('cancel')}
              </Button>
              <Button disabled={busy} onClick={() => void applyDirectory()}>
                {t('settingsDataLocationApply')}
              </Button>
            </>
          }
        >
          <div className={styles.dataLocationConfirm}>
            <code className={styles.dataPath} title={pending.path}>
              {pending.path}
            </code>
            <p>{t('settingsDataLocationExistingDescription')}</p>
            <p>{t('settingsDataLocationRestart')}</p>
          </div>
        </Modal>
      ) : null}
    </>
  )
}

const AboutSettings = () => {
  const t = useTranslate()
  const [info, setInfo] = useState<DesktopAppInfo | null>(null)
  const bridge = desktopBridge()
  const version =
    info?.version ??
    document.querySelector('meta[name="application-version"]')?.getAttribute('content') ??
    'dev'

  useEffect(() => {
    if (!bridge) {
      return
    }
    let cancelled = false
    void bridge
      .getAppInfo()
      .then((value) => {
        if (!cancelled) {
          setInfo(value)
        }
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [bridge])

  return (
    <div className={styles.about}>
      <div className={styles.aboutHero}>
        <img className={styles.aboutIcon} src="/deepseek-icon.png" alt="" />
        <div>
          <div className={styles.aboutTitle}>{t('appName')}</div>
          <div className={styles.aboutVersion}>{t('settingsAboutVersionValue', { version })}</div>
        </div>
      </div>
      <p className={styles.aboutDescription}>{t('settingsAboutDescription')}</p>
      <div className={styles.aboutMeta}>
        <AboutMeta label={t('settingsAboutVersion')} value={version} />
        {info ? (
          <AboutMeta
            label={t('settingsAboutRuntime')}
            value={`Electron ${info.electronVersion} · Chromium ${info.chromeVersion}`}
          />
        ) : null}
        <AboutMeta
          label={t('settingsAboutPlatform')}
          value={info ? `${info.platform} ${info.arch}` : 'Web'}
        />
        <AboutMeta
          label={t('settingsAboutDataLocation')}
          value={info?.dataDirectory ?? t('settingsDataLocationBrowser')}
        />
      </div>
    </div>
  )
}

const AboutMeta = ({ label, value }: { label: string; value: string }) => (
  <div className={styles.aboutMetaRow}>
    <span>{label}</span>
    <span title={value}>{value}</span>
  </div>
)

/** 覆盖导入的二次确认，叠在设置弹窗上 */
const ImportConfirm = ({
  historyImport,
}: {
  historyImport: ReturnType<typeof useHistoryImport>
}) => {
  const t = useTranslate()
  return (
    <Modal
      title={t('historyImportConfirmTitle')}
      className={styles.importConfirm}
      onClose={historyImport.cancel}
      footer={
        <>
          <Button variant="outlined" size="m" autoFocus onClick={historyImport.cancel}>
            {t('cancel')}
          </Button>
          <Button variant="dangerOutlined" size="m" onClick={() => void historyImport.confirm()}>
            {t('historyImportConfirm')}
          </Button>
        </>
      }
    >
      <div className={styles.importConfirmText}>{t('historyImportConfirmDescription')}</div>
    </Modal>
  )
}

const themeOptions: { value: ThemePreference; label: TranslationKey; icon: ReactNode }[] = [
  {
    value: 'light',
    label: 'avatarMenuSettingsDialogThemeSelectLightOption',
    icon: <IconLightOutline16 />,
  },
  {
    value: 'dark',
    label: 'avatarMenuSettingsDialogThemeSelectDarkOption',
    icon: <IconDarkOutline16 />,
  },
  {
    value: 'system',
    label: 'avatarMenuSettingsDialogThemeSelectSystemOption',
    icon: <IconFollowsystemOutline16 />,
  },
]

/**
 * 主题项：标题下方浅色 / 深色 / 跟随系统三个选块。
 * 与下方语言选项连续排列。
 */
const ThemeSetting = () => {
  const t = useTranslate()
  const themePreference = useSettings((state) => state.themePreference)
  const label = t('avatarMenuSettingsDialogThemeItemLabel')
  return (
    <div className={styles.theme}>
      {label}
      <div role="radiogroup" aria-label={label} className={styles.themeOptions}>
        {themeOptions.map((option) => (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={themePreference === option.value}
            className={clsx(
              styles.themeOption,
              themePreference === option.value && styles.themeOptionSelected
            )}
            onClick={() => setThemePreference(option.value)}
          >
            {option.icon}
            {t(option.label)}
          </button>
        ))}
      </div>
    </div>
  )
}

/** `reason` 为失败原因的文案 key，展示时按当前语言翻译后填入 `message` 参数。 */
type Status = (TranslationMessage & { error?: boolean; reason?: TranslationKey }) | null

/** 导出失败附带原因：预期的错误用对应文案作原因，其他错误用错误信息。 */
const errorStatus = (key: TranslationKey, error: unknown): Status => ({
  key,
  ...(error instanceof BackupError
    ? { reason: error.key }
    : { params: { message: error instanceof Error ? error.message : String(error) } }),
  error: true,
})

const SettingCell = ({
  label,
  labelTrailing,
  description,
  status,
  action,
  className,
}: {
  label: string
  labelTrailing?: ReactNode
  description?: string
  status: Status
  action: ReactNode
  className?: string
}) => {
  const t = useTranslate()
  return (
    <div className={clsx(styles.cell, styles.row, className)}>
      <div className={styles.text}>
        <div className={clsx(styles.label, labelTrailing && styles.labelWithAccessory)}>
          <span>{label}</span>
          {labelTrailing}
        </div>
        {status || description ? (
          <div className={clsx(styles.description, status?.error && styles.error)}>
            {status
              ? t(status.key, status.reason ? { message: t(status.reason) } : status.params)
              : description}
          </div>
        ) : null}
      </div>
      {action}
    </div>
  )
}

/** 选文件后先提示覆盖；确认后才检查文件并执行导入，任何错误都提示导入失败。 */
const useHistoryImport = () => {
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState<Status>(null)
  const importing = useRef(false)

  const confirm = async () => {
    if (!file || importing.current) {
      return
    }
    importing.current = true
    setFile(null)
    setBusy(true)
    setStatus(null)
    try {
      const count = await importHistory(file)
      setStatus({ key: count === 1 ? 'historyImportedOne' : 'historyImported', params: { count } })
    } catch {
      setStatus({ key: 'historyImportFailed', error: true })
    } finally {
      importing.current = false
      setBusy(false)
    }
  }

  return { file, busy, status, select: setFile, cancel: () => setFile(null), confirm }
}

/** 导入 = 覆盖：用选中文件替换本地全部会话与附件。 */
const ImportHistory = ({
  historyImport,
  disabled,
}: {
  historyImport: ReturnType<typeof useHistoryImport>
  disabled: boolean
}) => {
  const t = useTranslate()
  const inputRef = useRef<HTMLInputElement>(null)

  return (
    <SettingCell
      label={t('historyImport')}
      description={t('historyImportDescription')}
      status={historyImport.status}
      action={
        <>
          <Button
            variant="outlined"
            size="m"
            className={clsx(styles.cellButton, styles.uploadButton)}
            disabled={disabled}
            onClick={() => inputRef.current?.click()}
          >
            <IconUploadOutline14 />
            {t('upload')}
          </Button>
          <input
            ref={inputRef}
            type="file"
            accept=".zip,application/zip,application/x-zip-compressed"
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0]
              event.target.value = ''
              if (file) {
                historyImport.select(file)
              }
            }}
          />
        </>
      }
    />
  )
}

/** 将全部会话及图片导出为 ZIP 文件并下载 */
const ExportHistory = ({ disabled }: { disabled: boolean }) => {
  const t = useTranslate()
  const empty = useChatStore((state) => state.sessions.length === 0)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState<Status>(null)

  const onExport = async () => {
    setBusy(true)
    setStatus(null)
    try {
      const { name, blob } = await exportHistory()
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = name
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 10_000)
    } catch (error) {
      setStatus(errorStatus('historyExportFailed', error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <SettingCell
      label={t('exportAllLabel')}
      description={t('historyExportDescription')}
      status={status}
      action={
        <Button
          variant="outlined"
          size="m"
          className={styles.cellButton}
          disabled={disabled || busy || empty}
          onClick={() => void onExport()}
        >
          <IconDownloadOutline16 />
          {t('exportAllDownload')}
        </Button>
      }
    />
  )
}
