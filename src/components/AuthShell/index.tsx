import React from 'react'

import { Brand } from '@/components/Brand'
import { IconCheck } from '@/components/ui/icons'

type Props = {
  title: string
  intro?: React.ReactNode
  sideTitle: string
  sidePoints: string[]
  children: React.ReactNode
}

/** Two-panel layout for login and sign-up. The board panel hides on small screens. */
export const AuthShell = ({ title, intro, sideTitle, sidePoints, children }: Props) => (
  <div className="auth">
    <aside className="auth-side on-board">
      <Brand />
      <div className="stack">
        <h2>{sideTitle}</h2>
        <ul className="checklist">
          {sidePoints.map((p) => (
            <li key={p}>
              <IconCheck style={{ color: 'var(--accent)' }} />
              <p>{p}</p>
            </li>
          ))}
        </ul>
      </div>
    </aside>
    <main className="auth-main">
      <div className="auth-card">
        <Brand className="auth-mobile-brand" />
        <div className="stack" style={{ gap: '0.6rem' }}>
          <h1>{title}</h1>
          {intro ? <p className="muted">{intro}</p> : null}
        </div>
        {children}
      </div>
    </main>
  </div>
)
