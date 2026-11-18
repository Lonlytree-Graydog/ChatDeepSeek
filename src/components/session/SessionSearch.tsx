import clsx from 'clsx'
import {
  useEffect,
  useId,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from 'react'
import { create } from 'zustand'
import { useTranslate } from '../../i18n/index.js'
import { selectSession, useChatStore } from '../../services/chat/store.js'
import {
  searchSessionHistory,
  type SessionSearchHit,
  type SessionSearchMatch,
} from '../../services/chat/search.js'
import { IconButton } from '../base/IconButton.js'
import { IconSearchOutline16 } from '../base/icons.js'
import { Modal } from '../base/Modal.js'
import { closeMobileSider } from '../sider/mobileSiderState.js'
import styles from './SessionSearch.module.css'

const useSessionSearch = create(() => ({ open: false }))

export const openSessionSearch = () => useSessionSearch.setState({ open: true })
const closeSessionSearch = () => useSessionSearch.setState({ open: false })

type DisplayHit = Omit<SessionSearchHit, 'match'> & {
  match: SessionSearchMatch | 'recent'
}

const highlighted = (text: string, query: string) => {
  const needle = query.trim().toLocaleLowerCase()
  if (!needle) {
    return text
  }
  const source = text.toLocaleLowerCase()
  const nodes: ReactNode[] = []
  let cursor = 0
  for (let index = source.indexOf(needle); index !== -1; index = source.indexOf(needle, cursor)) {
    if (index > cursor) {
      nodes.push(text.slice(cursor, index))
    }
    nodes.push(<mark key={`${index}-${cursor}`}>{text.slice(index, index + needle.length)}</mark>)
    cursor = index + needle.length
  }
  if (cursor < text.length) {
    nodes.push(text.slice(cursor))
  }
  return nodes.length > 0 ? nodes : text
}

const SearchDialog = () => {
  const t = useTranslate()
  const listId = useId()
  const recentSessions = useChatStore((state) => state.sessions)
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<DisplayHit[]>([])
  const [loading, setLoading] = useState(false)
  const [activeIndex, setActiveIndex] = useState(0)

  useEffect(() => {
    const normalized = query.trim()
    if (!normalized) {
      setResults(
        recentSessions.slice(0, 8).map((session) => ({
          sessionId: session.id,
          title: session.title,
          snippet: '',
          updatedAt: session.updatedAt,
          match: 'recent',
        }))
      )
      setLoading(false)
      return
    }

    let cancelled = false
    setLoading(true)
    const timer = window.setTimeout(() => {
      void searchSessionHistory(normalized)
        .then((hits) => {
          if (!cancelled) {
            setResults(hits)
          }
        })
        .catch(() => {
          if (!cancelled) {
            setResults([])
          }
        })
        .finally(() => {
          if (!cancelled) {
            setLoading(false)
          }
        })
    }, 120)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [query, recentSessions])

  useEffect(() => {
    setActiveIndex((current) => Math.min(current, Math.max(0, results.length - 1)))
  }, [results])

  const openResult = (hit: DisplayHit | undefined) => {
    if (!hit) {
      return
    }
    closeSessionSearch()
    closeMobileSider()
    selectSession(hit.sessionId)
  }

  const onInputKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActiveIndex((current) => (results.length === 0 ? 0 : (current + 1) % results.length))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActiveIndex((current) =>
        results.length === 0 ? 0 : (current - 1 + results.length) % results.length
      )
    } else if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
      event.preventDefault()
      openResult(results[activeIndex])
    }
  }

  return (
    <Modal
      title={t('searchSessions')}
      closable
      className={styles.dialog}
      mainClassName={styles.main}
      onClose={closeSessionSearch}
    >
      <div className={styles.searchBox}>
        <span className={styles.searchIcon} aria-hidden>
          <IconSearchOutline16 />
        </span>
        <input
          autoFocus
          className={styles.input}
          value={query}
          maxLength={120}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded
          aria-controls={listId}
          aria-activedescendant={results[activeIndex] ? `${listId}-${activeIndex}` : undefined}
          placeholder={t('searchSessionsPlaceholder')}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={onInputKeyDown}
        />
        <span className={styles.escape}>{t('searchEscape')}</span>
      </div>

      <div className={styles.resultsHeader}>
        <span>{query.trim() ? t('searchResults') : t('searchRecentSessions')}</span>
        {query.trim() && !loading ? (
          <span className={styles.count}>{t('searchResultCount', { count: results.length })}</span>
        ) : null}
      </div>

      <div id={listId} role="listbox" aria-label={t('searchSessions')} className={styles.results}>
        {loading ? <div className={styles.state}>{t('searchingSessions')}</div> : null}
        {!loading && results.length === 0 ? (
          <div className={styles.state}>{t('searchNoResults')}</div>
        ) : null}
        {!loading
          ? results.map((hit, index) => (
              <button
                key={hit.sessionId}
                id={`${listId}-${index}`}
                type="button"
                role="option"
                aria-selected={activeIndex === index}
                className={clsx(styles.result, activeIndex === index && styles.resultActive)}
                onFocus={() => setActiveIndex(index)}
                onMouseEnter={() => setActiveIndex(index)}
                onClick={() => openResult(hit)}
              >
                <span className={styles.resultTitle}>
                  {highlighted(hit.title || t('untitledChat'), query)}
                </span>
                {hit.snippet ? (
                  <span className={styles.snippet}>{highlighted(hit.snippet, query)}</span>
                ) : null}
              </button>
            ))
          : null}
      </div>
    </Modal>
  )
}

/** 搜索入口状态与快捷键；快捷键只在渲染端挂一次监听。 */
export const SessionSearch = () => {
  const open = useSessionSearch((state) => state.open)

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLocaleLowerCase() === 'k') {
        event.preventDefault()
        openSessionSearch()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  return open ? <SearchDialog /> : null
}

export const SessionSearchButton = ({ tabIndex }: { tabIndex?: number }) => {
  const t = useTranslate()
  return (
    <IconButton
      size="m"
      tone="primary"
      icon={<IconSearchOutline16 />}
      tooltip={t('searchSessionsTooltip')}
      tooltipPlacement="bottom"
      tabIndex={tabIndex}
      onClick={openSessionSearch}
    />
  )
}
