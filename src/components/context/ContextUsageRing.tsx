import clsx from 'clsx'
import { formatUsagePercent } from '../../services/chat/context.js'
import styles from './ContextUsageRing.module.css'

type RingTone = 'normal' | 'warning' | 'danger'

const toneFor = (ratio: number): RingTone =>
  ratio >= 0.95 ? 'danger' : ratio >= 0.8 ? 'warning' : 'normal'

/**
 * THESIS: Show the next request's context pressure as a compact instrument,
 * refusing both a hidden setting and a dashboard-sized number in the composer.
 * OWN-WORLD: Existing DeepSeek rounding, hairlines, semantic type, and restrained blue.
 * STORY: The user sees how much room is left, recognizes pressure, and can open details.
 * FIRST VIEWPORT: A 34px ring sits immediately before Send without changing the toolbar rhythm.
 * FORM: Local extension of the established composer.
 */
export const ContextUsageRing = ({
  ratio,
  compacting = false,
  large = false,
  showValue = true,
  className,
  ariaLabel,
}: {
  ratio: number
  compacting?: boolean
  large?: boolean
  showValue?: boolean
  className?: string
  ariaLabel: string
}) => {
  const normalized = Math.min(1, Math.max(0, ratio))
  const percent = formatUsagePercent(normalized)
  const radius = large ? 25 : 13.5
  const circumference = 2 * Math.PI * radius
  return (
    <span
      role="img"
      aria-label={ariaLabel}
      className={clsx(
        styles.ring,
        large ? styles.large : showValue ? styles.compact : styles.compactBare,
        showValue && large && percent.length > 2 && styles.dense,
        styles[toneFor(normalized)],
        compacting && styles.compacting,
        className
      )}
    >
      <svg viewBox="0 0 36 36" aria-hidden="true">
        <circle className={styles.track} cx="18" cy="18" r={radius} />
        <circle
          className={styles.progress}
          cx="18"
          cy="18"
          r={radius}
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - normalized)}
        />
        {compacting ? <circle className={styles.activity} cx="18" cy="18" r="16.5" /> : null}
      </svg>
      {showValue ? (
        <span className={styles.value}>
          {percent}
          {large ? <span className={styles.unit}>%</span> : null}
        </span>
      ) : null}
    </span>
  )
}
