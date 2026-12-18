export const hasConfiguredTextChatProvider = ({
  apiKeyConfigured,
  lmStudioConfigured,
}: {
  apiKeyConfigured: boolean
  lmStudioConfigured: boolean
}) => apiKeyConfigured || lmStudioConfigured
