import React from 'react'

type Props = {
  title: React.ReactNode
  /** Right side of the title row, e.g. <Link className="btn btn-quiet btn-sm">View all</Link> */
  action?: React.ReactNode
  children: React.ReactNode
  className?: string
  id?: string
}

/** Titled block on overview pages (no panel around it). Sections are 32 px apart. */
export function Section({ title, action, children, className = '', id }: Props) {
  const headingId = id ? `${id}-title` : undefined
  return (
    <section className={`app-section ${className}`} id={id} aria-labelledby={headingId}>
      <div className="section-title">
        <h2 id={headingId}>{title}</h2>
        {action}
      </div>
      {children}
    </section>
  )
}
