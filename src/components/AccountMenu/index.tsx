'use client'

import React, { useState } from 'react'

import { useServerActions } from '@/providers/ServerActions'

import { IconLogOut, IconMore } from '@/components/ui/icons'
import { Menu, MenuItem, MenuLabel, MenuSeparator } from '@/components/ui/Menu'

export type AccountInfo = {
  name: string
  roleLabel: string
  initials: string
  isAdmin: boolean
}

/** Account block: avatar + name + role, with a menu (Log out). No Payload admin or teacher-request links here on purpose. */
export function AccountMenu({
  account,
  variant,
}: {
  account: AccountInfo
  variant: 'sidebar' | 'topbar'
}) {
  const { auth } = useServerActions()
  const [leaving, setLeaving] = useState(false)

  async function logout() {
    setLeaving(true)
    try {
      await auth.logout()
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
