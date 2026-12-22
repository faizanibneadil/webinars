import React from 'react'

import { checkCanTeach, checkIsAdmin } from '@/access/utilities'
import type { AccountInfo } from '@/components/AccountMenu'
import { AppShell, type Badges, type NavRole } from '@/components/AppShell'
import type { User } from '@/payload-types'
import { countWaitingRequests } from '@/utilities/countWaitingRequests'
import { countTeacherRequests } from '@/utilities/countTeacherRequests'
import { getSessionUser } from '@/utilities/getSessionUser'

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
    canDelete: user.role === 'student',
  }

  return (
    <AppShell role={role} badges={badges} account={account}>
      {children}
    </AppShell>
  )
}
