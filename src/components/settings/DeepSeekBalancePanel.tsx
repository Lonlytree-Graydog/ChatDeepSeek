import { useCallback, useEffect, useRef, useState } from 'react'
import clsx from 'clsx'
import { IconCheckOutline16, IconRefreshOutline16, IconWarningOutline16 } from '../base/icons.js'
import { IconButton } from '../base/IconButton.js'
import { useTranslate, type TranslationKey } from '../../i18n/index.js'
import {
  getDeepSeekBalance,
  type DeepSeekBalance,
  type DeepSeekBalanceInfo,
} from '../../services/api/balance.js'
import { classifyApiError } from '../../services/api/errors.js'
import { useSettings } from '../../services/settings.js'
import styles from './Settings.module.css'

type BalanceSnapshot = {
  keyRevision: number
  balance: DeepSeekBalance
  fetchedAt: number
}

type BalanceFailure = {
  keyRevision: number
  message: TranslationKey
}

const CURRENCY_SYMBOLS: Record<string, string> = {
  CNY: '¥',
  USD: '$',
}

const formatAmount = (currency: string, amount: string) => {
  const symbol = CURRENCY_SYMBOLS[currency]
  return symbol ? `${symbol}${amount}` : `${currency} ${amount}`
}

const describeBalanceFailure = (error: unknown): TranslationKey => {
  const condition = classifyApiError(error)
  if (condition === 'unauthorized') {
    return 'settingsDeepSeekBalanceInvalidKey'
  }
  if (condition === 'network') {
    return 'settingsDeepSeekBalanceNetworkError'
  }
  if (condition === 'rateLimited' || condition === 'serverBusy') {
    return 'settingsDeepSeekBalanceServiceUnavailable'
  }
  return 'settingsDeepSeekBalanceLoadFailed'
}

const BalanceRow = ({ balance }: { balance: DeepSeekBalanceInfo }) => {
  const t = useTranslate()
  return (
    <div className={styles.balanceAmountRow}>
      <strong className={styles.balanceAmount}>
        {formatAmount(balance.currency, balance.totalBalance)}
      </strong>
      {balance.grantedBalance !== undefined || balance.toppedUpBalance !== undefined ? (
        <dl className={styles.balanceBreakdown}>
          {balance.grantedBalance !== undefined ? (
            <div>
              <dt>{t('settingsDeepSeekBalanceGranted')}</dt>
              <dd>{formatAmount(balance.currency, balance.grantedBalance)}</dd>
            </div>
          ) : null}
          {balance.toppedUpBalance !== undefined ? (
            <div>
              <dt>{t('settingsDeepSeekBalanceToppedUp')}</dt>
              <dd>{formatAmount(balance.currency, balance.toppedUpBalance)}</dd>
            </div>
          ) : null}
        </dl>
      ) : null}
    </div>
  )
}

/**
 * 设置页中的 DeepSeek 账户余额。数据只留在当前组件内；展开区域、保存 Key 或手动刷新时重新查询。
 */
export const DeepSeekBalancePanel = ({
  configured,
  expanded,
  keyRevision,
}: {
  configured: boolean
  expanded: boolean
  keyRevision: number
}) => {
  const t = useTranslate()
  const locale = useSettings((state) => state.locale)
  const [snapshot, setSnapshot] = useState<BalanceSnapshot | null>(null)
  const [failure, setFailure] = useState<BalanceFailure | null>(null)
  const [loading, setLoading] = useState(false)
  const controllerRef = useRef<AbortController | null>(null)

  const load = useCallback(async () => {
    controllerRef.current?.abort()
    const controller = new AbortController()
    controllerRef.current = controller
    setLoading(true)
    setFailure(null)
    try {
      const balance = await getDeepSeekBalance(controller.signal)
      if (controller.signal.aborted || controllerRef.current !== controller) {
        return
      }
      setSnapshot({ keyRevision, balance, fetchedAt: Date.now() })
    } catch (error) {
      if (controller.signal.aborted || controllerRef.current !== controller) {
        return
      }
      setFailure({ keyRevision, message: describeBalanceFailure(error) })
    } finally {
      if (controllerRef.current === controller) {
        controllerRef.current = null
        setLoading(false)
      }
    }
  }, [keyRevision])

  useEffect(() => {
    if (!configured || !expanded) {
      const controller = controllerRef.current
      controllerRef.current = null
      controller?.abort()
      setLoading(false)
      return
    }
    void load()
    return () => {
      const controller = controllerRef.current
      controllerRef.current = null
      controller?.abort()
    }
  }, [configured, expanded, load])

  if (!configured) {
    return null
  }

  const visibleSnapshot = snapshot?.keyRevision === keyRevision ? snapshot : null
  const visibleFailure = failure?.keyRevision === keyRevision ? failure : null
  const updatedAt = visibleSnapshot
    ? new Intl.DateTimeFormat(locale, {
        hour: '2-digit',
        minute: '2-digit',
      }).format(visibleSnapshot.fetchedAt)
    : null

  return (
    <section
      className={clsx(
        styles.balancePanel,
        visibleSnapshot && !visibleSnapshot.balance.isAvailable && styles.balancePanelWarning
      )}
      aria-labelledby="deepseek-balance-title"
      aria-busy={loading}
    >
      <div className={styles.balanceHeader}>
        <div className={styles.balanceHeading}>
          <span id="deepseek-balance-title">{t('settingsDeepSeekBalance')}</span>
          {updatedAt ? (
            <span className={styles.balanceUpdated}>
              {t('settingsDeepSeekBalanceUpdatedAt', { time: updatedAt })}
            </span>
          ) : null}
        </div>
        <IconButton
          size="xs"
          className={clsx(styles.balanceRefresh, loading && styles.balanceRefreshSpinning)}
          icon={<IconRefreshOutline16 />}
          tooltip={
            loading ? t('settingsDeepSeekBalanceRefreshing') : t('settingsDeepSeekBalanceRefresh')
          }
          disabled={loading}
          onClick={() => void load()}
        />
      </div>

      <div className={styles.balanceBody} aria-live="polite">
        {!visibleSnapshot && (loading || !visibleFailure) ? (
          <div className={styles.balanceLoading} role="status">
            <span className={styles.balanceLoadingAmount} aria-hidden="true" />
            <span className={styles.balanceLoadingDetail} aria-hidden="true" />
            <span>{t('settingsDeepSeekBalanceLoading')}</span>
          </div>
        ) : visibleSnapshot ? (
          <>
            <div
              className={clsx(
                styles.balanceStatus,
                !visibleSnapshot.balance.isAvailable && styles.balanceStatusWarning
              )}
            >
              {visibleSnapshot.balance.isAvailable ? (
                <IconCheckOutline16 />
              ) : (
                <IconWarningOutline16 />
              )}
              <span>
                {t(
                  visibleSnapshot.balance.isAvailable
                    ? 'settingsDeepSeekBalanceAvailable'
                    : 'settingsDeepSeekBalanceUnavailable'
                )}
              </span>
            </div>
            {visibleSnapshot.balance.balances.length > 0 ? (
              <div className={styles.balanceAmounts}>
                {visibleSnapshot.balance.balances.map((balance, index) => (
                  <BalanceRow key={`${balance.currency}-${index}`} balance={balance} />
                ))}
              </div>
            ) : (
              <div className={styles.balanceInlineError}>{t('settingsDeepSeekBalanceNoInfo')}</div>
            )}
            {visibleFailure ? (
              <div className={styles.balanceInlineError}>
                {t('settingsDeepSeekBalanceStale', { reason: t(visibleFailure.message) })}
              </div>
            ) : null}
          </>
        ) : visibleFailure ? (
          <div className={styles.balanceError} role="alert">
            <IconWarningOutline16 />
            <span>{t(visibleFailure.message)}</span>
          </div>
        ) : null}
      </div>
    </section>
  )
}
