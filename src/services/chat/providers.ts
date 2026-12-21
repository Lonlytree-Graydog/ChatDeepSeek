export const hasConfiguredTextChatProvider = ({
  apiKeyConfigured,
  lmStudioConfigured,
  strataConfigured = false,
}: {
  apiKeyConfigured: boolean
  lmStudioConfigured: boolean
  strataConfigured?: boolean
}) => apiKeyConfigured || lmStudioConfigured || strataConfigured
