import { useMemo } from 'react'
import { useTranslate } from '../../i18n/index.js'
import { getVisibleMessages } from '../../services/chat/branches.js'
import {
  AUTO_COMPACT_THRESHOLD,
  formatTokenCount,
  formatTokenExact,
  formatUsagePercent,
  getContextUsage,
  getContextUsageHistory,
  type ContextBreakdown,
} from '../../services/chat/context.js'
import {
  composeChatSystemPrompt,
  composeLmStudioSystemPrompt,
} from '../../services/chat/systemPrompt.js'
import { DEFAULT_DEEPSEEK_TARGET, isChatTarget } from '../../services/chat/targets.js'
import { useChatStore } from '../../services/chat/store.js'
import { useSettings } from '../../services/settings.js'
import { ContextUsageRing } from './ContextUsageRing.js'
import styles from './ContextSettings.module.css'

const compositionRows: {
  key: Exclude<keyof ContextBreakdown, 'totalTokens'>
  label:
    | 'contextSystem'
    | 'contextUser'
    | 'contextAssistant'
    | 'contextAttachments'
    | 'contextCheckpoint'
    | 'contextServerServices'
  className: string
}[] = [
  { key: 'systemTokens', label: 'contextSystem', className: styles.system },
  { key: 'userTokens', label: 'contextUser', className: styles.user },
  { key: 'assistantTokens', label: 'contextAssistant', className: styles.assistant },
  { key: 'attachmentTokens', label: 'contextAttachments', className: styles.attachments },
  { key: 'checkpointTokens', label: 'contextCheckpoint', className: styles.checkpoint },
  { key: 'otherTokens', label: 'contextServerServices', className: styles.other },
]

const percentage = (value: number, total: number) =>
  total > 0 ? Math.min(100, Math.max(0, (value / total) * 100)) : 0

export const ContextSettings = () => {
  const t = useTranslate()
  const activeId = useChatStore((state) => state.activeId)
  const session = useChatStore((state) =>
    state.activeId !== null && Object.hasOwn(state.sessionCache, state.activeId)
      ? state.sessionCache[state.activeId]
      : undefined
  )
  const compacting = useChatStore((state) =>
    state.activeId === null ? false : state.compacting[state.activeId] === true
  )
  const globalChatPrompt = useSettings((state) => state.globalChatPrompt)
  const newChatTarget = useChatStore((state) => state.newChatTarget)
  const target =
    session && isChatTarget(session.chatTarget)
      ? session.chatTarget
      : session
        ? DEFAULT_DEEPSEEK_TARGET
        : newChatTarget
  const isLmStudio = target.provider === 'lmStudio'
  const contextWindow = target.provider === 'lmStudio' ? target.contextWindow : undefined
  const history = useMemo(() => (session ? getVisibleMessages(session) : []), [session])
  const systemPrompt = useMemo(
    () =>
      isLmStudio
        ? composeLmStudioSystemPrompt(globalChatPrompt)
        : composeChatSystemPrompt(globalChatPrompt),
    [globalChatPrompt, isLmStudio]
  )
  const usage = useMemo(
    () =>
      getContextUsage({
        session,
        history,
        systemPrompt,
        contextWindow,
        target,
      }),
    [contextWindow, history, session, systemPrompt, target]
  )
  const points = useMemo(
    () => getContextUsageHistory(history, contextWindow, target).slice(-10),
    [contextWindow, history, target]
  )
  const percent = Math.min(100, usage.ratio * 100)
  const thresholdPercent = AUTO_COMPACT_THRESHOLD * 100
  const chartScale = Math.max(0.001, ...points.map((point) => point.ratio * 1.08))

  return (
    <div className={styles.dashboard}>
      <section className={styles.overview} aria-labelledby="context-dashboard-title">
        <ContextUsageRing
          ratio={usage.ratio}
          compacting={compacting}
          large
          ariaLabel={t('contextUsageTooltip', {
            percent: formatUsagePercent(usage.ratio),
            used: formatTokenCount(usage.promptTokens),
            total: formatTokenCount(usage.contextWindow),
          })}
        />
        <div className={styles.overviewText}>
          <h3 id="context-dashboard-title" className={styles.title}>
            {activeId === null ? t('contextNoSession') : t('contextDashboardTitle')}
          </h3>
          <p className={styles.description}>
            {compacting ? t('contextCompacting') : t('contextDashboardDescription')}
          </p>
          <div
            className={styles.occupancyTrack}
            role="progressbar"
            aria-label={t('contextDashboardTitle')}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(percent)}
          >
            <span className={styles.occupancyFill} style={{ width: `${percent}%` }} />
          </div>
          <div className={styles.overviewMeta}>
            <span>
              {t('contextUsedLabel')} <strong>{formatTokenCount(usage.promptTokens)}</strong> /{' '}
              {formatTokenCount(usage.contextWindow)}
            </span>
            <span className={styles.overviewMetaEnd}>
              {usage.cacheReadTokens > 0 ? (
                <span className={styles.cacheRead} title={t('contextCacheReadDescription')}>
                  {t('contextCacheRead', {
                    tokens: formatTokenCount(usage.cacheReadTokens),
                  })}
                </span>
              ) : null}
              <span>{formatUsagePercent(usage.ratio)}%</span>
            </span>
          </div>
        </div>
      </section>

      <section className={styles.metrics} aria-label={t('contextSettingsLabel')}>
        <div>
          <span>{t('contextRemaining')}</span>
          <strong>{formatTokenCount(usage.remainingTokens)}</strong>
        </div>
        <div>
          <span>{t('contextWindow')}</span>
          <strong>{formatTokenCount(usage.contextWindow)}</strong>
        </div>
        <div>
          <span>{t('contextRequests')}</span>
          <strong>{usage.requestCount}</strong>
        </div>
      </section>

      <div className={styles.detailGrid}>
        <section className={styles.panel} aria-labelledby="context-composition-title">
          <div className={styles.panelHeader}>
            <div className={styles.panelTitle}>
              <h4 id="context-composition-title">{t('contextComposition')}</h4>
              <span className={styles.estimateBadge} title={t('contextEstimatedDescription')}>
                {t('contextEstimated')}
              </span>
            </div>
            <span>{formatTokenExact(usage.breakdown.totalTokens)}</span>
          </div>
          <div className={styles.compositionBar} aria-hidden="true">
            {compositionRows.map((row) => {
              const share = percentage(usage.breakdown[row.key], usage.breakdown.totalTokens)
              return share > 0 ? (
                <span key={row.key} className={row.className} style={{ width: `${share}%` }} />
              ) : null
            })}
          </div>
          <div className={styles.legend}>
            {compositionRows.map((row) => (
              <div key={row.key} className={styles.legendRow}>
                <i className={row.className} aria-hidden="true" />
                <span>{t(row.label)}</span>
                <strong>{formatTokenCount(usage.breakdown[row.key])}</strong>
              </div>
            ))}
          </div>
        </section>

        <section className={styles.panel} aria-labelledby="context-requests-title">
          <div className={styles.panelHeader}>
            <h4 id="context-requests-title">{t('contextRecentRequests')}</h4>
            <span>
              {points.length > 0
                ? `${t('contextLastRequests', { count: points.length })} · ${t('contextAdaptiveScale')}`
                : ''}
            </span>
          </div>
          {points.length > 0 ? (
            <div className={styles.historyChart}>
              {points.map((point, index) => (
                <span
                  key={point.id}
                  className={styles.historyColumn}
                  title={t('contextRequestUsage', {
                    count: index + 1,
                    used: formatTokenExact(point.promptTokens),
                  })}
                >
                  <i
                    style={{
                      height: `${Math.max(8, Math.min(100, (point.ratio / chartScale) * 100))}%`,
                    }}
                  />
                </span>
              ))}
            </div>
          ) : (
            <div className={styles.empty}>{t('contextNoRequests')}</div>
          )}
        </section>
      </div>

      <section className={styles.compaction} aria-labelledby="context-compaction-title">
        <div>
          <div className={styles.compactionTitleRow}>
            <h4 id="context-compaction-title">{t('contextAutomaticCompaction')}</h4>
            <span className={styles.enabled}>
              {t('contextAutoEnabled', { percent: thresholdPercent })}
            </span>
          </div>
          <p>
            {usage.compaction
              ? t('contextCompactionDone', {
                  rounds: usage.compaction.coveredRounds,
                  before: formatTokenCount(usage.compaction.tokensBefore),
                  after: formatTokenCount(usage.compaction.tokensAfter),
                })
              : t('contextCompactionNone', { percent: thresholdPercent })}
          </p>
        </div>
        {usage.compaction ? (
          <span className={styles.strategy}>
            {t(
              usage.compaction.strategy === 'model'
                ? 'contextCompactionModel'
                : 'contextCompactionLocal'
            )}
          </span>
        ) : null}
      </section>
    </div>
  )
}
