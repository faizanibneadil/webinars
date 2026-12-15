'use client'

import React, { useState } from 'react'

import { api } from '@/lib/api'

import { IconLogOut, IconMore, IconSettings, IconUserPlus } from '../ui/icons'
import { Menu, MenuItem, MenuLabel, MenuSeparator } from '../ui/Menu'

export type AccountInfo = {
  name: string
  roleLabel: string
  initials: string
  isAdmin: boolean
  /** Students who have not asked yet get a "Request teacher access" link */
  canRequestTeaching: boolean
}

/** Account block: avatar + name + role, with a menu (Admin panel, teacher access, Log out). */
export function AccountMenu({
  account,
  variant,
}: {
  account: AccountInfo
  variant: 'sidebar' | 'topbar'
}) {
  const [leaving, setLeaving] = useState(false)

  async function logout() {
    setLeaving(true)
    try {
      await api('/users/logout', { method: 'POST' })
    } catch {
      // Cookie may already be gone; continue to the home page either way
    }
    // Full load on purpose: drops all client state of the logged-in session
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign('/')
  }

  const items = (
    <>
      {variant === 'topbar' ? (
        <>
          <MenuLabel>
            <strong>{account.name}</strong>
            <span>{account.roleLabel}</span>
          </MenuLabel>
          <MenuSeparator />
        </>
      ) : null}
      {account.isAdmin ? (
        <MenuItem href="/admin" external icon={<IconSettings />}>
          Admin panel
        </MenuItem>
      ) : null}
      {account.canRequestTeaching ? (
        <MenuItem href="/student#teacher-access" icon={<IconUserPlus />}>
          Request teacher access
        </MenuItem>
      ) : null}
      {account.isAdmin || account.canRequestTeaching ? <MenuSeparator /> : null}
      <MenuItem onSelect={logout} disabled={leaving} icon={<IconLogOut />}>
        {leaving ? 'Logging out…' : 'Log out'}
      </MenuItem>
    </>
  )

  if (variant === 'topbar') {
    return (
      <Menu
        label="Account menu"
        triggerClassName="avatar-btn"
        trigger={
          <span className="avatar" aria-hidden>
            {account.initials}
          </span>
        }
      >
        {items}
      </Menu>
    )
  }

  return (
    <>
      <span className="avatar" aria-hidden>
        {account.initials}
      </span>
      <div className="account-who">
        <strong title={account.name}>{account.name}</strong>
        <span>{account.roleLabel}</span>
      </div>
      <Menu
        label="Account menu"
        placement="top"
        align="start"
        triggerClassName="btn btn-quiet btn-icon btn-sm"
        trigger={<IconMore />}
      >
        {items}
      </Menu>
    </>
  )
}
