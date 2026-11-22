import clsx from 'clsx'
import { memo } from 'react'
import { useTranslate } from '../../i18n/index.js'
import styles from './MessageNavigator.module.css'

export type MessageNavigatorItem = {
  id: string
  label: string
}

export const MessageNavigator = memo(function MessageNavigator({
  items,
  activeId,
  onNavigate,
}: {
  items: MessageNavigatorItem[]
  activeId: string | null
  onNavigate: (id: string) => void
}) {
  const t = useTranslate()
  return (
    <nav className={styles.navigator} aria-label={t('messageNavigatorLabel')}>
      <div className={styles.list}>
        {items.map((item) => {
          const active = item.id === activeId
          return (
            <button
              key={item.id}
              type="button"
              className={clsx(styles.item, active && styles.active)}
              title={item.label}
              aria-current={active ? 'location' : undefined}
              onClick={(event) => {
                onNavigate(item.id)
                if (event.detail > 0) {
                  event.currentTarget.blur()
                }
              }}
            >
              <span className={styles.label}>{item.label}</span>
              <span className={styles.marker} aria-hidden />
            </button>
          )
        })}
      </div>
    </nav>
  )
})
