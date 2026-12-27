import clsx from 'clsx'
import { useEffect, useRef } from 'react'
import type { Source } from '../../services/chat/view.js'
import { useTranslate } from '../../i18n/index.js'
import { IconCloseOutline16 } from '../base/icons.js'
import { IconButton } from '../base/IconButton.js'
import { closeSearchPanel, useSearchPanel } from './searchPanelState.js'
import { SourceCard } from './SourceCard.js'
import styles from './SearchPanel.module.css'

const ResultSourceCard = ({ source, highlighted }: { source: Source; highlighted: boolean }) => {
  const cardRef = useRef<HTMLAnchorElement>(null)
  useEffect(() => {
    if (highlighted) {
      const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      cardRef.current?.scrollIntoView({
        behavior: reduceMotion ? 'auto' : 'smooth',
        block: 'nearest',
        inline: 'nearest',
      })
    }
  }, [highlighted])
  return (
    <SourceCard
      source={source}
      className={clsx(styles.item, highlighted && styles.itemActive)}
      thumbnailUrl={source.imageUrl ?? undefined}
      anchorRef={cardRef}
    />
  )
}

/** 右侧「搜索结果」面板 */
export const SearchPanel = () => {
  const t = useTranslate()
  const entry = useSearchPanel((state) => state.entry)
  const sources = useSearchPanel((state) => state.sources)
  const hoveredSourceUrl = useSearchPanel((state) => state.hoveredSourceUrl)
  if (!entry) {
    return null
  }
  return (
    <aside className={styles.panel}>
      <div className={styles.header}>
        <div role="heading" className={styles.title}>
          {t('searchResult')}
        </div>
        <IconButton
          icon={<IconCloseOutline16 />}
          aria-label={t('close')}
          onClick={closeSearchPanel}
        />
      </div>
      <div className={styles.content}>
        {sources.map((source) => (
          <ResultSourceCard
            key={`${entry}-${source.url}-${source.imageUrl}`}
            source={source}
            highlighted={source.url === hoveredSourceUrl}
          />
        ))}
      </div>
    </aside>
  )
}
