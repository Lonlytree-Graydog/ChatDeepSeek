import { create } from 'zustand'
import { getApiKeyStatus } from '../../services/api/client.js'
import { setApiKeyConfigured, useSettings } from '../../services/settings.js'

/** 设置弹窗的分组：外观、模型、快捷键、上下文、数据、帮助与关于 */
export type SettingsSection =
  | 'appearance'
  | 'chat'
  | 'shortcuts'
  | 'context'
  | 'data'
  | 'help'
  | 'about'

export type ChatSettingsArea = 'conversation' | 'speech' | 'media'

/** 设置弹窗：侧边栏底部、没有 API Key 时的操作与 401 提示都可以打开；section 为打开时选中的分组 */
export const useSettingsDialog = create(() => ({
  open: false,
  section: 'appearance' as SettingsSection,
  chatArea: 'conversation' as ChatSettingsArea,
}))

export const openSettings = (
  section: SettingsSection,
  chatArea: ChatSettingsArea = 'conversation'
) => useSettingsDialog.setState({ open: true, section, chatArea })

export const setChatSettingsArea = (chatArea: ChatSettingsArea) =>
  useSettingsDialog.setState({ chatArea })

export const closeSettings = () => useSettingsDialog.setState({ open: false })

/** 启动时从本地后端读取 DeepSeek API Key 状态。 */
export const initApiKey = async () => {
  let configured = false
  try {
    configured = await getApiKeyStatus()
  } catch {
    configured = false
  }
  setApiKeyConfigured(configured)
  return configured
}

/** 本地后端没有 Key 时打开设置并选中 API Key 所在的「模型与对话」 */
export const ensureApiKey = () => {
  if (useSettings.getState().apiKeyConfigured) {
    return true
  }
  openSettings('chat')
  return false
}
