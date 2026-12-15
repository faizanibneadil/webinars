import React from 'react'

type Props = {
  icon?: React.ReactNode
  title: React.ReactNode
  children?: React.ReactNode
  /** Optional action, e.g. <Link className="btn btn-secondary btn-sm"> */
  action?: React.ReactNode
  /** Render inside its own panel (default) or bare inside an existing container */
  bare?: boolean
}

/** Empty list placeholder: icon tile, title, one line of help, optional action. */
export function EmptyState({ icon, title, children, action, bare }: Props) {
  return (
    <div className={bare ? 'empty' : 'panel empty'}>
      {icon ? <span className="empty-icon">{icon}</span> : null}
      <h3>{title}</h3>
      {children ? <p>{children}</p> : null}
      {action}
    </div>
  )
}
