export const HtmlPreviewFrame = ({
  code,
  title,
  className,
}: {
  code: string
  title: string
  className?: string
}) => {
  return (
    <iframe
      className={className}
      title={title}
      srcDoc={code}
      sandbox="allow-scripts allow-forms allow-modals allow-popups"
      referrerPolicy="no-referrer"
    />
  )
}
