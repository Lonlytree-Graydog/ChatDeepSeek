import { useEffect, useState } from 'react'
import { prepareHtmlMath } from '../../services/markdown/htmlMath.js'

type PreparedPreview = {
  input: string
  srcDoc: string
}

export const HtmlPreviewFrame = ({
  code,
  title,
  className,
}: {
  code: string
  title: string
  className?: string
}) => {
  const hasPotentialMath = code.includes('\\[')
  const [prepared, setPrepared] = useState<PreparedPreview | null>(null)

  useEffect(() => {
    if (!hasPotentialMath) {
      return
    }
    let cancelled = false
    void prepareHtmlMath(code).then(
      (srcDoc) => {
        if (!cancelled) {
          setPrepared({ input: code, srcDoc })
        }
      },
      () => {
        if (!cancelled) {
          setPrepared({ input: code, srcDoc: code })
        }
      }
    )
    return () => {
      cancelled = true
    }
  }, [code, hasPotentialMath])

  const srcDoc = prepared?.input === code ? prepared.srcDoc : hasPotentialMath ? '' : code

  return (
    <iframe
      className={className}
      title={title}
      srcDoc={srcDoc}
      sandbox="allow-scripts allow-forms allow-modals allow-popups"
      referrerPolicy="no-referrer"
    />
  )
}
