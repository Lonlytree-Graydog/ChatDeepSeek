export type DeepSeekBalanceInfo = {
  currency: string
  totalBalance: string
  grantedBalance?: string
  toppedUpBalance?: string
}

export type DeepSeekBalance = {
  isAvailable: boolean
  balances: DeepSeekBalanceInfo[]
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const requireText = (value: unknown, field: string): string => {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(`DeepSeek balance response is missing ${field}`)
  }
  return value.trim()
}

const optionalText = (value: unknown, field: string): string | undefined => {
  if (value === undefined) {
    return undefined
  }
  return requireText(value, field)
}

/**
 * DeepSeek 的金额以字符串返回。这里保留原始十进制文本，避免经过浮点运算后改变用户看到的余额。
 */
export const parseDeepSeekBalance = (value: unknown): DeepSeekBalance => {
  if (!isRecord(value) || typeof value.is_available !== 'boolean') {
    throw new Error('DeepSeek balance response is missing is_available')
  }
  if (!Array.isArray(value.balance_infos)) {
    throw new Error('DeepSeek balance response is missing balance_infos')
  }
  const balances = value.balance_infos.map((item, index): DeepSeekBalanceInfo => {
    if (!isRecord(item)) {
      throw new Error(`DeepSeek balance entry ${index} is invalid`)
    }
    const grantedBalance = optionalText(item.granted_balance, 'granted_balance')
    const toppedUpBalance = optionalText(item.topped_up_balance, 'topped_up_balance')
    return {
      currency: requireText(item.currency, 'currency').toUpperCase(),
      totalBalance: requireText(item.total_balance, 'total_balance'),
      ...(grantedBalance === undefined ? {} : { grantedBalance }),
      ...(toppedUpBalance === undefined ? {} : { toppedUpBalance }),
    }
  })
  return {
    isAvailable: value.is_available,
    balances,
  }
}
