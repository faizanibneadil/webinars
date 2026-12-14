import React from 'react'

import { AppHeader } from '@/components/app/AppHeader'
import { getSessionUser } from '@/lib/session'

/** Logged-in area (student and teacher pages). Pages still check their own role. */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser()
  // Pages call requireUser(path), which redirects to /login?next=<path>
  if (!user) return <>{children}</>

  return (
    <div className="app">
      <AppHeader user={user} />
      <main className="app-main">
        <div className="container">{children}</div>
      </main>
    </div>
  )
}
