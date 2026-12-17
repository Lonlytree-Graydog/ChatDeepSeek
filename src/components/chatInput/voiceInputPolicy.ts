import type { SpeechRecognitionProvider } from '../../services/api/speech.js'

export const canStartVoiceInput = ({
  provider,
  apiKeyConfigured,
  openAICompatibleApiKeyConfigured,
  importingHistory,
}: {
  provider: SpeechRecognitionProvider
  apiKeyConfigured: boolean
  openAICompatibleApiKeyConfigured?: boolean
  importingHistory: boolean
}) =>
  !importingHistory &&
  (provider === 'capsWriter' ||
    (provider === 'deepseek' && apiKeyConfigured) ||
    (provider === 'openAICompatible' && openAICompatibleApiKeyConfigured === true))
