import clsx from 'clsx'
import { useEffect, useState } from 'react'
import { useIsMobile } from '../../app/viewport.js'
import { useTranslate } from '../../i18n/index.js'
import { useGreeting } from '../../services/greeting/engine.js'
import { useSettings } from '../../services/settings.js'
import { ChatInput } from '../chatInput/ChatInput.js'
import { MobileHeader } from './MobileHeader.js'
import styles from './Welcome.module.css'

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)'
const GREETING_TRANSITION_DURATION = 240

const useReducedMotion = () => {
  const [reduced, setReduced] = useState(() => window.matchMedia(REDUCED_MOTION_QUERY).matches)
  useEffect(() => {
    const query = window.matchMedia(REDUCED_MOTION_QUERY)
    const update = () => setReduced(query.matches)
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [])
  return reduced
}

/** 旧文案叠放在新文案下方交叉淡化；减少动态效果时直接更新，不做延迟。 */
const useAnimatedGreeting = (text: string) => {
  const reducedMotion = useReducedMotion()
  const [current, setCurrent] = useState(text)
  const [transition, setTransition] = useState<{ from: string; to: string } | null>(null)

  useEffect(() => {
    if (text === current) {
      return
    }
    if (reducedMotion) {
      setCurrent(text)
      setTransition(null)
      return
    }
    setTransition({ from: current, to: text })
    const timer = window.setTimeout(() => {
      setCurrent(text)
      setTransition(null)
    }, GREETING_TRANSITION_DURATION)
    return () => window.clearTimeout(timer)
  }, [current, reducedMotion, text])

  return transition ?? { from: null, to: current }
}

/** 新对话：问候语 + 输入框。桌面端居中；移动端输入框吸底 */
export const Welcome = () => {
  const t = useTranslate()
  const isMobile = useIsMobile()
  const aiGreetingEnabled = useSettings((state) => state.aiGreetingEnabled)
  const generatedGreeting = useGreeting((state) => state.text)
  const greeting = aiGreetingEnabled
    ? (generatedGreeting ?? t('welcomeMessageChat250808'))
    : t('welcomeMessageChat250808')
  const display = useAnimatedGreeting(greeting)

  return (
    <div className={styles.container}>
      {isMobile ? <MobileHeader /> : null}
      <div className={styles.welcome}>
        <div className={styles.greeting} aria-live="polite" aria-atomic="true">
          {display.from ? (
            <span className={clsx(styles.greetingText, styles.greetingExit)} aria-hidden="true">
              {display.from}
            </span>
          ) : null}
          <span
            key={display.to}
            className={clsx(styles.greetingText, display.from ? styles.greetingEnter : null)}
          >
            {display.to}
          </span>
        </div>
        <ChatInput sessionId={null} />
        {isMobile ? <div className={styles.caveat}>{t('contentCaveat')}</div> : null}
      </div>
    </div>
  )
}
