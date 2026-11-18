import clsx from 'clsx'
import { IconPanelLeftOutline16, NewChatIcon } from '../base/icons.js'
import { useTranslate } from '../../i18n/index.js'
import { setSiderCollapsed } from '../../services/settings.js'
import { newChat } from '../../services/chat/store.js'
import { IconButton } from '../base/IconButton.js'
import { SessionSearchButton } from '../session/SessionSearch.js'
import styles from './Sider.module.css'

/** 收起后左上角的按钮组 */
export const CollapsedSider = ({ visible }: { visible: boolean }) => {
  const t = useTranslate()
  return (
    <div
      className={clsx(styles.collapsed, visible && styles.collapsedVisible)}
      aria-hidden={!visible}
    >
      <div className={styles.collapsedGroup}>
        <IconButton
          size="m"
          tone="primary"
          icon={<IconPanelLeftOutline16 />}
          tooltip={t('expandSiderbarButton')}
          tabIndex={visible ? 0 : -1}
          onClick={() => setSiderCollapsed(false)}
        />
        <SessionSearchButton tabIndex={visible ? 0 : -1} />
        <IconButton
          size="m"
          tone="primary"
          icon={<NewChatIcon />}
          tooltip={t('newChat')}
          tabIndex={visible ? 0 : -1}
          onClick={newChat}
        />
      </div>
    </div>
  )
}
