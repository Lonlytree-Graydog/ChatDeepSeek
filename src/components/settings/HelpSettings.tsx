import { useState } from 'react'
import { useTranslate } from '../../i18n/index.js'
import { IconSearchOutline16 } from '../base/icons.js'
import styles from './Settings.module.css'

export const HelpSettings = () => {
  const t = useTranslate()
  const [query, setQuery] = useState('')
  const sections = [
    ['helpQuickStartTitle', 'helpQuickStartBody'],
    ['helpTextModelsTitle', 'helpTextModelsBody'],
    ['helpLmStudioTitle', 'helpLmStudioBody'],
    ['helpModelServicesTitle', 'helpModelServicesBody'],
    ['helpPersonalizationTitle', 'helpPersonalizationBody'],
    ['helpComfyUITitle', 'helpComfyUIBody'],
    ['helpFilesTitle', 'helpFilesBody'],
    ['helpMediaTitle', 'helpMediaBody'],
    ['helpDataTitle', 'helpDataBody'],
  ] as const
  const normalizedQuery = query.trim().toLocaleLowerCase()
  const visibleSections = normalizedQuery
    ? sections.filter(([title, body]) =>
        `${t(title)}\n${t(body)}`.toLocaleLowerCase().includes(normalizedQuery)
      )
    : sections

  return (
    <div className={styles.help}>
      <div className={styles.helpSearch}>
        <IconSearchOutline16 />
        <input
          type="search"
          value={query}
          aria-label={t('helpSearchPlaceholder')}
          placeholder={t('helpSearchPlaceholder')}
          spellCheck={false}
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>
      <p className={styles.helpIntro}>{t('helpIntro')}</p>
      {visibleSections.map(([title, body]) => (
        <section key={title} className={styles.helpSection}>
          <h3>{t(title)}</h3>
          <p>{t(body)}</p>
        </section>
      ))}
      {visibleSections.length === 0 ? (
        <p className={styles.helpSearchEmpty} role="status">
          {t('helpSearchEmpty', { query: query.trim() })}
        </p>
      ) : null}
    </div>
  )
}
