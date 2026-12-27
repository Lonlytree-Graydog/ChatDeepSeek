import { useState } from 'react'
import type { Source } from '../../services/chat/view.js'
import { hasImageResults } from '../../services/chat/imageSearchResults.js'
import { useTranslate } from '../../i18n/index.js'
import { IconCloseOutline16 } from '../base/icons.js'
import { IconButton } from '../base/IconButton.js'
import { closeSearchPanel, useSearchPanel } from './searchPanelState.js'
import { SourceCard } from './SourceCard.js'
import styles from './SearchPanel.module.css'

const ImageSourceCard = ({ source }: { source: Source }) => {
  const [imageFailed, setImageFailed] = useState(false)
  const imageUrl = source.imageUrl
  if (!imageUrl || imageFailed) {
    return <SourceCard source={source} className={styles.gridSource} />
  }
  return (
    <a className={styles.imageCard} href={source.url} target="_blank" rel="noreferrer">
      <div className={styles.imageFrame}>
        <img
          className={styles.image}
          src={imageUrl}
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setImageFailed(true)}
        />
      </div>
      <div className={styles.imageCopy}>
        {source.siteName ? <div className={styles.imageSite}>{source.siteName}</div> : null}
        <div className={styles.imageTitle}>{source.title}</div>
      </div>
    </a>
  )
}

/** 右侧「搜索结果」面板 */
export const SearchPanel = () => {
  const t = useTranslate()
  const entry = useSearchPanel((state) => state.entry)
  const sources = useSearchPanel((state) => state.sources)
  if (!entry) {
    return null
  }
  const showImageGrid = hasImageResults(sources)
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
        {showImageGrid ? (
          <div className={styles.imageGrid}>
            {sources.map((source) => (
              <ImageSourceCard key={`${entry}-${source.url}-${source.imageUrl}`} source={source} />
            ))}
          </div>
        ) : (
          sources.map((source) => (
            <SourceCard key={source.url} source={source} className={styles.item} />
          ))
        )}
      </div>
    </aside>
  )
}
