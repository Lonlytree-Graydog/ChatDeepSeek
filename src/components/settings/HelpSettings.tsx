import { useTranslate } from '../../i18n/index.js'
import styles from './Settings.module.css'

export const HelpSettings = () => {
  const t = useTranslate()
  const sections = [
    ['helpQuickStartTitle', 'helpQuickStartBody'],
    ['helpApiTitle', 'helpApiBody'],
    ['helpPersonalizationTitle', 'helpPersonalizationBody'],
    ['helpComfyUITitle', 'helpComfyUIBody'],
    ['helpFilesTitle', 'helpFilesBody'],
    ['helpMediaTitle', 'helpMediaBody'],
    ['helpShortcutsTitle', 'helpShortcutsBody'],
    ['helpDataTitle', 'helpDataBody'],
  ] as const

  return (
    <div className={styles.help}>
      <p className={styles.helpIntro}>{t('helpIntro')}</p>
      {sections.map(([title, body]) => (
        <section key={title} className={styles.helpSection}>
          <h3>{t(title)}</h3>
          <p>{t(body)}</p>
        </section>
      ))}
    </div>
  )
}
