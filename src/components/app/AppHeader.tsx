import React from 'react'

import type { User } from '@/payload-types'

import { Brand } from '../site/Brand'
import { LogoutButton } from './LogoutButton'

const roleLabel = (user: Pick<User, 'role' | 'teacherStatus'>) => {
  if (user.role === 'admin') return 'Admin'
  if (user.role === 'teacher') return 'Teacher'
  if (user.teacherStatus === 'pending') return 'Student, teacher request pending'
  return 'Student'
}

/** Top bar of the logged-in area. Tasks 5-7 can pass nav links as children. */
export const AppHeader = ({ user, children }: { user: User; children?: React.ReactNode }) => (
  <header className="app-header on-board">
    <div className="container">
      <Brand href="/dashboard" />
      {children ? <nav className="app-nav">{children}</nav> : null}
      <div className="app-user">
        <div className="who">
          <strong title={user.name || user.username}>{user.name || user.username}</strong>
          <span>{roleLabel(user)}</span>
        </div>
        {user.role === 'admin' ? (
          // Payload admin has its own root layout, so a full page load is wanted here
          // eslint-disable-next-line @next/next/no-html-link-for-pages
          <a className="btn btn-ghost btn-sm" href="/admin">
            Admin panel
          </a>
        ) : null}
        <LogoutButton />
      </div>
    </div>
  </header>
)
