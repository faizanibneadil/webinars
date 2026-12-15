import React from 'react'

export type BadgeTone = 'neutral' | 'brand' | 'success' | 'warning' | 'danger' | 'accent'

/** Small pill for states that are not class/enrollment statuses (use StatusPill for those). */
export function Badge({
  tone = 'neutral',
  children,
  className = '',
}: {
  tone?: BadgeTone
  children: React.ReactNode
  className?: string
}) {
  const toneClass = tone === 'neutral' ? '' : ` badge-${tone}`
  return <span className={`badge${toneClass} ${className}`.trim()}>{children}</span>
}
