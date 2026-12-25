import { useState } from 'react'
import { useTranslate } from '../../i18n/index.js'
import { deepSeekCapabilityMessageKeys } from '../../i18n/deepSeekModelCapabilities.js'
import {
  getDeepSeekModelProfile,
  getUnsupportedDeepSeekModelCapabilities,
} from '../../services/chat/targets.js'
import { Button } from '../base/Button.js'
import { IconWarningOutline16 } from '../base/icons.js'
import { Modal } from '../base/Modal.js'
import { Switch } from '../base/Switch.js'
import styles from './DeepSeekProNotice.module.css'

export const DeepSeekProNotice = ({
  onCancel,
  onConfirm,
}: {
  onCancel: () => void
  onConfirm: (dontRemind: boolean) => void
}) => {
  const t = useTranslate()
  const [dontRemind, setDontRemind] = useState(false)
  const profile = getDeepSeekModelProfile('deepseek-v4-pro')
  const limitations = profile ? getUnsupportedDeepSeekModelCapabilities(profile) : []

  return (
    <Modal
      title={t('deepSeekProNoticeTitle')}
      onClose={onCancel}
      footer={
        <>
          <Button variant="outlined" size="m" onClick={onCancel}>
            {t('cancel')}
          </Button>
          <Button size="m" onClick={() => onConfirm(dontRemind)}>
            {t('deepSeekProNoticeConfirm')}
          </Button>
        </>
      }
    >
      <div className={styles.lead}>
        <IconWarningOutline16 />
        <span>{t('deepSeekProNoticeDescription')}</span>
      </div>
      <section className={styles.cost}>
        <strong>{t('deepSeekProNoticeCostTitle')}</strong>
        <p>{t('deepSeekProNoticeCostDescription')}</p>
      </section>
      {limitations.length > 0 ? (
        <section className={styles.limitations}>
          <strong>{t('deepSeekProNoticeLimitationsTitle')}</strong>
          <ul>
            {limitations.map((capability) => (
              <li key={capability}>
                {t('deepSeekProNoticeUnsupportedItem', {
                  feature: t(deepSeekCapabilityMessageKeys[capability]),
                })}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <div className={styles.preference}>
        <div>
          <strong>{t('deepSeekProNoticeSuppress')}</strong>
          <small>{t('deepSeekProNoticeSuppressDescription')}</small>
        </div>
        <Switch
          checked={dontRemind}
          ariaLabel={t('deepSeekProNoticeSuppress')}
          onChange={setDontRemind}
        />
      </div>
    </Modal>
  )
}
