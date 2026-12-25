import { API_ORIGIN, ApiError, request } from './client.js'
import { parseDeepSeekBalance, type DeepSeekBalance } from './balanceCore.js'

const BALANCE_URL = `${API_ORIGIN}/user/balance`

export type { DeepSeekBalance, DeepSeekBalanceInfo } from './balanceCore.js'

/**
 * 通过本地后端代理读取当前 Key 对应账户的余额。Key 只由后端注入，不会返回浏览器。
 */
export const getDeepSeekBalance = async (signal?: AbortSignal): Promise<DeepSeekBalance> => {
  const response = await request(BALANCE_URL, { signal })
  let body: unknown
  try {
    body = await response.json()
  } catch {
    throw new ApiError('protocol', 'DeepSeek balance response is not valid JSON')
  }
  try {
    return parseDeepSeekBalance(body)
  } catch (error) {
    throw new ApiError(
      'protocol',
      error instanceof Error ? error.message : 'DeepSeek balance response is invalid'
    )
  }
}
