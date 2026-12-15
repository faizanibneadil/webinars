import React from 'react'

import { checkCanTeach } from '@/access'
import { AppHeader } from '@/components/app/AppHeader'
import { TeacherNav } from '@/components/teacher/TeacherNav'
import { getSessionUser } from '@/lib/session'
import { getPayloadClient } from '@/lib/teacher'

/** Logged-in area (student and teacher pages). Pages still check their own role. */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser()
  // Pages call requireUser(path), which redirects to /login?next=<path>
  if (!user) return <>{children}</>

  let nav: React.ReactNode = null
  if (checkCanTeach(user)) {
    const payload = await getPayloadClient()
    const { totalDocs } = await payload
      .count({
        collection: 'enrollments',
        where: { status: { equals: 'pending' } },
        user,
        overrideAccess: false,
      })
      .catch(() => ({ totalDocs: 0 }))
    nav = <TeacherNav pending={totalDocs} />
  }

  return (
    <div className="app">
      <AppHeader user={user}>{nav}</AppHeader>
      <main className="app-main">
        <div className="container">{children}</div>
      </main>
    </div>
  )
}
