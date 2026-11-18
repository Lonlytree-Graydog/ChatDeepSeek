import clsx from 'clsx'
import { useEffect, useMemo, useState } from 'react'
import { useTranslate } from '../../i18n/index.js'
import {
  IconMultiSelectOutline16,
  IconPanelLeftOutline16,
  IconPinOutline16,
  IconSettingsOutline16,
  IconTrashOutline16,
  NewChatIcon,
} from '../base/icons.js'
import { setSiderCollapsed } from '../../services/settings.js'
import { groupSessions } from '../../services/chat/sessionGroups.js'
import {
  newChat,
  removeSession,
  removeSessions,
  setSessionsPinned,
  useChatStore,
} from '../../services/chat/store.js'
import type { SessionSummary } from '../../services/chat/types.js'
import { Button } from '../base/Button.js'
import { IconButton } from '../base/IconButton.js'
import { Modal } from '../base/Modal.js'
import { showToast } from '../base/toastState.js'
import { openSettings } from '../settings/settingsDialogState.js'
import { closeMobileSider, useMobileSider } from './mobileSiderState.js'
import { SessionItem } from './SessionItem.js'
import { SessionSearchButton } from '../session/SessionSearch.js'
import styles from './Sider.module.css'

/** 展开的侧边栏：名称与收起按钮、开启新对话、按时间分组的会话列表、底部设置；移动端放在抽屉里，收起按钮关闭抽屉 */
export const Sider = ({
  mobile = false,
  collapsed = false,
}: {
  mobile?: boolean
  collapsed?: boolean
}) => {
  const t = useTranslate()
  const sessions = useChatStore((state) => state.sessions)
  const activeId = useChatStore((state) => state.activeId)
  const [now, setNow] = useState(Date.now)
  const groups = useMemo(() => groupSessions(sessions, now, t), [sessions, now, t])
  const [deleting, setDeleting] = useState<SessionSummary | null>(null)
  const [deletePending, setDeletePending] = useState(false)
  const [selectionMode, setSelectionMode] = useState(false)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set())
  const [selectionPending, setSelectionPending] = useState(false)
  const [deleteSelectedOpen, setDeleteSelectedOpen] = useState(false)
  const selectedCount = selectedIds.size
  const allSelected = sessions.length > 0 && selectedCount === sessions.length
  const allSelectedPinned =
    selectedCount > 0 &&
    sessions.filter((session) => selectedIds.has(session.id)).every((session) => session.pinned)

  useEffect(() => {
    setSelectedIds((current) => {
      const next = new Set(
        [...current].filter((id) => sessions.some((session) => session.id === id))
      )
      return next.size === current.size ? current : next
    })
    if (sessions.length === 0) {
      setSelectionMode(false)
    }
  }, [sessions])

  const closeSelection = () => {
    setSelectionMode(false)
    setSelectedIds(new Set())
  }

  const toggleSelectionMode = () => {
    if (selectionMode) {
      closeSelection()
    } else {
      setSelectedIds(new Set())
      setSelectionMode(true)
    }
  }

  const toggleSessionSelection = (id: string) => {
    setSelectedIds((current) => {
      const next = new Set(current)
      if (next.has(id)) {
        next.delete(id)
      } else {
        next.add(id)
      }
      return next
    })
  }

  const toggleSelectAll = () => {
    setSelectedIds(
      allSelected ? new Set() : new Set(sessions.map((session) => session.id))
    )
  }

  const pinSelected = async () => {
    if (selectedCount === 0 || selectionPending) {
      return
    }
    setSelectionPending(true)
    try {
      if (await setSessionsPinned([...selectedIds], !allSelectedPinned)) {
        closeSelection()
      } else {
        showToast({ key: 'sessionPinFailed', type: 'error' })
      }
    } finally {
      setSelectionPending(false)
    }
  }

  const pinSession = async (session: SessionSummary) => {
    if (!(await setSessionsPinned([session.id], !session.pinned))) {
      showToast({ key: 'sessionPinFailed', type: 'error' })
    }
  }

  const startSessionSelection = (id: string) => {
    setSelectedIds(new Set([id]))
    setSelectionMode(true)
  }

  const deleteSelected = async () => {
    if (selectedCount === 0 || selectionPending) {
      return
    }
    setSelectionPending(true)
    try {
      const failed = await removeSessions([...selectedIds])
      if (failed.length === 0) {
        setDeleteSelectedOpen(false)
        closeSelection()
      } else {
        setSelectedIds(new Set(failed))
        setDeleteSelectedOpen(false)
        showToast({ key: 'sessionDeleteFailed', type: 'error' })
      }
    } finally {
      setSelectionPending(false)
    }
  }

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    const refresh = () => {
      clearTimeout(timer)
      const time = Date.now()
      setNow(time)
      const midnight = new Date(time).setHours(24, 0, 0, 0)
      timer = setTimeout(refresh, midnight - time)
    }
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        refresh()
      }
    }
    refresh()
    document.addEventListener('visibilitychange', onVisibilityChange)
    window.addEventListener('focus', refresh)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisibilityChange)
      window.removeEventListener('focus', refresh)
    }
  }, [])

  return (
    <div
      className={clsx(
        styles.sider,
        mobile && styles.mobile,
        collapsed && !mobile && styles.siderCollapsed
      )}
    >
      <div className={styles.top}>
        <div className={styles.appName}>{t('appName')}</div>
        <div className={styles.topActions}>
          <SessionSearchButton />
          <IconButton
            size="m"
            icon={<IconPanelLeftOutline16 />}
            tooltip={t('collapseSiderbarButton')}
            tooltipPlacement="bottom"
            onClick={() => (mobile ? closeMobileSider() : setSiderCollapsed(true))}
          />
        </div>
      </div>
      <button
        type="button"
        className={styles.newChat}
        onClick={() => {
          closeSelection()
          newChat()
          closeMobileSider()
        }}
      >
        <span className={styles.newChatIcon}>
          <NewChatIcon />
        </span>
        {t('newChat')}
      </button>
      <div className={styles.listWrap}>
        <div className={styles.listToolbar}>
          <IconButton
            size="xs"
            icon={<IconMultiSelectOutline16 />}
            tooltip={t(selectionMode ? 'exitMultiSelect' : 'multiSelect')}
            tooltipPlacement="bottom"
            className={clsx(selectionMode && styles.multiSelectActive)}
            disabled={sessions.length === 0 && !selectionMode}
            onClick={toggleSelectionMode}
          />
        </div>
        {selectionMode ? (
          <div className={styles.selectionToolbar}>
            <span>{t('selectedSessions', { count: selectedCount })}</span>
            <button type="button" onClick={toggleSelectAll}>
              {t(allSelected ? 'clearSelection' : 'selectAllSessions')}
            </button>
          </div>
        ) : null}
        <div className={styles.list}>
          {groups.map((group) => (
            <div key={group.key} className={styles.section}>
              <div className={styles.sectionHeader}>
                <span>{group.label}</span>
              </div>
              {group.sessions.map((session) => (
                <SessionItem
                  key={session.id}
                  session={session}
                  active={session.id === activeId}
                  selectionMode={selectionMode}
                  selected={selectedIds.has(session.id)}
                  onDelete={() => setDeleting(session)}
                  onPin={() => void pinSession(session)}
                  onMultiSelect={() => startSessionSelection(session.id)}
                  onToggleSelection={() => toggleSessionSelection(session.id)}
                />
              ))}
            </div>
          ))}
        </div>
      </div>
      <div className={styles.bottom}>
        {selectionMode ? (
          <div className={styles.selectionFooter} aria-busy={selectionPending}>
            <button
              type="button"
              className={styles.selectionAction}
              disabled={selectedCount === 0 || selectionPending}
              onClick={() => void pinSelected()}
            >
              <IconPinOutline16 />
              <span>
                {t(
                  allSelectedPinned
                    ? 'unpinSelectedSessions'
                    : 'pinSelectedSessions'
                )}
              </span>
            </button>
            <span className={styles.selectionDivider} aria-hidden />
            <button
              type="button"
              className={clsx(styles.selectionAction, styles.selectionDanger)}
              disabled={selectedCount === 0 || selectionPending}
              onClick={() => setDeleteSelectedOpen(true)}
            >
              <IconTrashOutline16 />
              <span>{t('delete')}</span>
            </button>
          </div>
        ) : (
          <button
            type="button"
            className={styles.settings}
            onClick={() => openSettings('appearance')}
          >
            <span className={styles.settingsIcon}>
              <IconSettingsOutline16 />
            </span>
            <span className={styles.settingsLabel}>{t('settings')}</span>
          </button>
        )}
      </div>
      {deleting ? (
        <Modal
          title={t('deleteSessionModalContentTitle')}
          onClose={() => {
            if (!deletePending) {
              setDeleting(null)
            }
          }}
          footer={
            <>
              <Button variant="outlined" disabled={deletePending} onClick={() => setDeleting(null)}>
                {t('cancel')}
              </Button>
              <Button
                variant="danger"
                disabled={deletePending}
                onClick={async () => {
                  setDeletePending(true)
                  try {
                    if (await removeSession(deleting.id)) {
                      setDeleting(null)
                    } else {
                      showToast({ key: 'sessionDeleteFailed', type: 'error' })
                    }
                  } finally {
                    setDeletePending(false)
                  }
                }}
              >
                {t('delete')}
              </Button>
            </>
          }
        >
          {t('deleteSessionWithFilesDescription')}
        </Modal>
      ) : null}
      {deleteSelectedOpen ? (
        <Modal
          title={t('deleteSelectedSessionsTitle')}
          onClose={() => {
            if (!selectionPending) {
              setDeleteSelectedOpen(false)
            }
          }}
          footer={
            <>
              <Button
                variant="outlined"
                disabled={selectionPending}
                onClick={() => setDeleteSelectedOpen(false)}
              >
                {t('cancel')}
              </Button>
              <Button
                variant="danger"
                disabled={selectionPending}
                onClick={() => void deleteSelected()}
              >
                {t('delete')}
              </Button>
            </>
          }
        >
          {t('deleteSelectedSessionsDescription', { count: selectedCount })}
        </Modal>
      ) : null}
    </div>
  )
}

/** 移动端抽屉：浮在页面上方，点空白区域关闭。 */
export const MobileSider = () => {
  const open = useMobileSider((state) => state.open)
  if (!open) {
    return null
  }
  return (
    <>
      <div className={styles.drawerMask} onClick={closeMobileSider} />
      <div className={styles.drawer}>
        <Sider mobile />
      </div>
    </>
  )
}
