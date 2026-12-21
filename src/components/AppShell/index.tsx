import React from 'react'

import type { AccountInfo } from '@/components/AccountMenu'
import { BottomNav } from './BottomNav'
import type { Badges, NavRole } from './nav'
import { Sidebar } from './Sidebar'
import { TopBar } from './TopBar'

export type { Badges, NavRole }

/** Logged-in layout: sidebar (desktop) or top bar + bottom tabs (below 1024 px). */
export function AppShell({
  role,
  badges,
  account,
  children,
}: {
  role: NavRole
  badges: Badges
  account: AccountInfo
  children: React.ReactNode
}) {
  return (
    <div className="app">
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <Sidebar role={role} badges={badges} account={account} />
      <div className="app-column">
        <TopBar role={role} account={account} />
        <main className="app-main" id="main">
          <div className="app-content">{children}</div>
        </main>
      </div>
      <BottomNav role={role} badges={badges} />
    </div>
  )
}
