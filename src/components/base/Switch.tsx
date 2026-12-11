import clsx from 'clsx'
import styles from './Switch.module.css'

/** 标准开关控件：保留按钮语义，通过 role=switch 向辅助技术暴露当前状态。 */
export const Switch = ({
  checked,
  onChange,
  ariaLabel,
  className,
  disabled = false,
}: {
  checked: boolean
  onChange: (checked: boolean) => void
  ariaLabel: string
  className?: string
  disabled?: boolean
}) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={ariaLabel}
    className={clsx(styles.switch, checked && styles.checked, className)}
    disabled={disabled}
    onClick={() => onChange(!checked)}
  >
    <span className={styles.thumb} aria-hidden="true" />
  </button>
)
