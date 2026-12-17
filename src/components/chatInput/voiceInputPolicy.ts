import type { SpeechRecognitionProvider } from '../../services/api/speech.js'

export const canStartVoiceInput = ({
  provider,
  apiKeyConfigured,
  importingHistory,
}: {
  provider: SpeechRecognitionProvider
  apiKeyConfigured: boolean
  importingHistory: boolean
}) => !importingHistory && (provider === 'capsWriter' || apiKeyConfigured)
