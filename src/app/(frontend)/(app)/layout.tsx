import React from 'react'

import { checkCanTeach, checkIsAdmin } from '@/access'
import { AdminNav } from '@/components/admin/AdminNav'
import { AppHeader } from '@/components/app/AppHeader'
import { StudentNav } from '@/components/student/StudentNav'
import { TeacherNav } from '@/components/teacher/TeacherNav'
import { countTeacherRequests } from '@/lib/admin'
import { getSessionUser } from '@/lib/session'
import { countWaitingRequests } from '@/lib/teacher'

/** Logged-in area (student, teacher and admin pages). Pages still check their own role. */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser()
  // Pages call requireUser(path), which redirects to /login?next=<path>
  if (!user) return <>{children}</>

  let nav: React.ReactNode = null
  if (checkIsAdmin(user)) {
    const [teacherRequests, enrollmentRequests] = await Promise.all([
      countTeacherRequests(user).catch(() => 0),
      countWaitingRequests(user).catch(() => 0),
    ])
    nav = <AdminNav teacherRequests={teacherRequests} enrollmentRequests={enrollmentRequests} />
  } else if (checkCanTeach(user)) {
    const totalDocs = await countWaitingRequests(user).catch(() => 0)
    nav = <TeacherNav pending={totalDocs} />
  } else if (user.role === 'student') {
    nav = <StudentNav />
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
