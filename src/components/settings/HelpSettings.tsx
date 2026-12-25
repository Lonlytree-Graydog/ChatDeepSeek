import { useState } from 'react'
import { useTranslate, type TranslationKey } from '../../i18n/index.js'
import {
  getDeepSeekModelProfile,
  getUnsupportedDeepSeekModelCapabilities,
  type DeepSeekModelCapability,
} from '../../services/chat/targets.js'
import { useSettings } from '../../services/settings.js'
import { IconSearchOutline16 } from '../base/icons.js'
import styles from './Settings.module.css'

const capabilityMessageKeys: Record<DeepSeekModelCapability, TranslationKey> = {
  images: 'helpDeepSeekCapabilityImages',
  serverTools: 'helpDeepSeekCapabilityServerTools',
  inlineTitle: 'helpDeepSeekCapabilityInlineTitle',
  latestReminder: 'helpDeepSeekCapabilityLatestReminder',
}

export const HelpSettings = () => {
  const t = useTranslate()
  const locale = useSettings((state) => state.locale)
  const [query, setQuery] = useState('')
  const deepSeekPro = getDeepSeekModelProfile('deepseek-v4-pro')
  const unsupportedCapabilities = deepSeekPro
    ? getUnsupportedDeepSeekModelCapabilities(deepSeekPro)
    : []
  const unsupportedLabel = new Intl.ListFormat(locale, {
    style: 'long',
    type: 'conjunction',
  }).format(unsupportedCapabilities.map((capability) => t(capabilityMessageKeys[capability])))
  const textModelsBody =
    t('helpTextModelsBody') +
    (unsupportedLabel
      ? ` ${t('helpTextModelLimitations', {
          model: t('chatModelDeepSeekPro'),
          features: unsupportedLabel,
        })}`
      : '')
  const sections: [title: string, body: string][] = [
    [t('helpQuickStartTitle'), t('helpQuickStartBody')],
    [t('helpTextModelsTitle'), textModelsBody],
    [t('helpLmStudioTitle'), t('helpLmStudioBody')],
    [t('helpModelServicesTitle'), t('helpModelServicesBody')],
    [t('helpPersonalizationTitle'), t('helpPersonalizationBody')],
    [t('helpComfyUITitle'), t('helpComfyUIBody')],
    [t('helpFilesTitle'), t('helpFilesBody')],
    [t('helpMediaTitle'), t('helpMediaBody')],
    [t('helpDataTitle'), t('helpDataBody')],
  ]
  const normalizedQuery = query.trim().toLocaleLowerCase()
  const visibleSections = normalizedQuery
    ? sections.filter(([title, body]) =>
        `${title}\n${body}`.toLocaleLowerCase().includes(normalizedQuery)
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
          <h3>{title}</h3>
          <p>{body}</p>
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
