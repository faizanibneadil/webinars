import React from 'react'

type Props = {
  /** Header title (renders a header bar when set) */
  title?: React.ReactNode
  /** Heading level of the title; defaults to h2 */
  as?: 'h2' | 'h3'
  /** Right side of the header bar, e.g. a btn-sm or a "View all" link */
  actions?: React.ReactNode
  /** Body without padding, for lists (.rows) and tables that sit edge to edge */
  flush?: boolean
  className?: string
  children?: React.ReactNode
} & Omit<React.HTMLAttributes<HTMLElement>, 'title'>

/** White surface with an optional header bar (title + actions). */
export function Panel({
  title,
  as: H = 'h2',
  actions,
  flush,
  className = '',
  children,
  ...rest
}: Props) {
  const hasHead = title != null || actions != null
  if (!hasHead) {
    return (
      <section className={`panel${flush ? ' panel-flush' : ''} ${className}`} {...rest}>
        {children}
      </section>
    )
  }
  return (
    <section className={`panel panel-flush ${className}`} {...rest}>
      <div className="panel-head">
        {title != null ? <H>{title}</H> : <span />}
        {actions ? <div className="panel-actions">{actions}</div> : null}
      </div>
      {flush ? children : <div className="panel-body">{children}</div>}
    </section>
  )
}
