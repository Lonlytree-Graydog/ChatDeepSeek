import type { DeepSeekModelCapability } from '../services/chat/targets.js'
import type { TranslationKey } from './index.js'

export const deepSeekCapabilityMessageKeys = {
  images: 'helpDeepSeekCapabilityImages',
  serverTools: 'helpDeepSeekCapabilityServerTools',
  inlineTitle: 'helpDeepSeekCapabilityInlineTitle',
  latestReminder: 'helpDeepSeekCapabilityLatestReminder',
} as const satisfies Record<DeepSeekModelCapability, TranslationKey>
