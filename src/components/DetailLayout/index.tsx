import React from 'react'

/**
 * Shared detail-page body: main column plus a 320 px aside (Details). One column on
 * narrow screens, with the aside after the main content.
 */
export function DetailLayout({ main, aside }: { main: React.ReactNode; aside: React.ReactNode }) {
  return (
    <div className="detail-grid">
      <div className="detail-main">{main}</div>
      <aside className="detail-aside">{aside}</aside>
    </div>
  )
}
