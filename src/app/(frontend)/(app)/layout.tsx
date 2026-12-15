import React from 'react'

import { checkCanTeach, checkIsAdmin } from '@/access'
import type { AccountInfo } from '@/components/app/AccountMenu'
import { AppShell } from '@/components/app/AppShell'
import type { Badges, NavRole } from '@/components/app/nav'
import { countTeacherRequests } from '@/lib/admin'
import { getSessionUser } from '@/lib/session'
import { countWaitingRequests } from '@/lib/teacher'
import type { User } from '@/payload-types'

const roleLabel = (user: Pick<User, 'role' | 'teacherStatus'>) => {
  if (user.role === 'admin') return 'Admin'
  if (user.role === 'teacher') return 'Teacher'
  if (user.teacherStatus === 'pending') return 'Student, teacher request pending'
  return 'Student'
}

const initials = (name: string) => {
  const parts = name
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
  const letters =
    parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : (parts[0] ?? '?').slice(0, 2)
  return letters.toUpperCase()
}

/** Logged-in area (student, teacher and admin pages). Pages still check their own role. */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser()
  // Pages call requireUser(path), which redirects to /login?next=<path>
  if (!user) return <>{children}</>

  let role: NavRole = 'student'
  let badges: Badges = {}
  if (checkIsAdmin(user)) {
    role = 'admin'
    const [teacherRequests, enrollmentRequests] = await Promise.all([
      countTeacherRequests(user).catch(() => 0),
      countWaitingRequests(user).catch(() => 0),
    ])
    badges = { teacherRequests, enrollmentRequests }
  } else if (checkCanTeach(user)) {
    role = 'teacher'
    badges = { enrollmentRequests: await countWaitingRequests(user).catch(() => 0) }
  }

  const name = user.name || user.username || 'Account'
  const account: AccountInfo = {
    name,
    roleLabel: roleLabel(user),
    initials: initials(name),
    isAdmin: role === 'admin',
    canRequestTeaching:
      role === 'student' && (!user.teacherStatus || user.teacherStatus === 'none'),
  }

  return (
    <AppShell role={role} badges={badges} account={account}>
      {children}
    </AppShell>
  )
}
