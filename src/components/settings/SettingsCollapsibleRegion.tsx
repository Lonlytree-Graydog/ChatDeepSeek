import { useLayoutEffect, useRef, type ReactNode } from 'react'
import styles from './Settings.module.css'

/** 高度过渡期间内容仍然挂载，折叠后通过 inert 阻止隐藏控件接收键盘焦点。 */
export const SettingsCollapsibleRegion = ({
  id,
  expanded,
  children,
}: {
  id: string
  expanded: boolean
  children: ReactNode
}) => {
  const regionRef = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    if (regionRef.current) {
      regionRef.current.inert = !expanded
    }
  }, [expanded])

  return (
    <div
      ref={regionRef}
      id={id}
      className={`${styles.settingsCollapsibleRegion} ${
        expanded ? styles.settingsCollapsibleRegionOpen : ''
      }`}
      aria-hidden={!expanded}
    >
      <div className={styles.settingsCollapsibleInner}>
        <div className={styles.settingsCollapsibleContent}>{children}</div>
      </div>
    </div>
  )
}
