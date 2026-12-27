import clsx from 'clsx'
import { useState, type Ref } from 'react'
import type { Source } from '../../services/chat/view.js'
import { formatDate } from '../../utils/format.js'
import { SiteLogo } from './SiteLogo.js'
import styles from './SourceCard.module.css'

/** 显示为 YYYY/MM/DD；无法解析的日期原样显示 */
const formatPublishedAt = (value: string | null) => (value ? (formatDate(value, '/') ?? value) : '')

/**
 * 搜索结果卡片：站点图标与名称、日期、标题、摘要。
 * 元数据缺失时省略摘要，图标使用链接图标兜底。
 */
export const SourceCard = ({
  source,
  className,
  thumbnailUrl,
  anchorRef,
}: {
  source: Source
  className?: string
  thumbnailUrl?: string
  anchorRef?: Ref<HTMLAnchorElement>
}) => {
  const date = formatPublishedAt(source.publishedAt)
  const [thumbnailState, setThumbnailState] = useState<'loading' | 'ready' | 'failed'>('loading')
  const showThumbnail = Boolean(thumbnailUrl) && thumbnailState !== 'failed'
  return (
    <a ref={anchorRef} className={styles.anchor} href={source.url} target="_blank" rel="noreferrer">
      <div className={clsx(styles.card, showThumbnail && styles.cardWithThumbnail, className)}>
        <div className={styles.body}>
          <div className={styles.meta}>
            <SiteLogo url={source.siteIcon} className={styles.siteIcon} />
            {source.siteName ? <span className={styles.siteName}>{source.siteName}</span> : null}
            {source.siteName && date ? <span className={styles.divider} /> : null}
            {date ? <span className={styles.date}>{date}</span> : null}
          </div>
          <div className={styles.title}>{source.title}</div>
          {source.snippet ? <div className={styles.snippet}>{source.snippet}</div> : null}
        </div>
        {showThumbnail ? (
          <div
            className={clsx(
              styles.thumbnailFrame,
              thumbnailState === 'ready' && styles.thumbnailFrameReady
            )}
          >
            <img
              className={styles.thumbnail}
              src={thumbnailUrl}
              alt=""
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              onLoad={() => setThumbnailState('ready')}
              onError={() => setThumbnailState('failed')}
            />
          </div>
        ) : null}
      </div>
    </a>
  )
}
