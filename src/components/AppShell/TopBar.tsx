'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import React from 'react'

import { site } from '@/lib/site'

import { BrandMark } from '@/components/ui/icons'
import { AccountMenu, type AccountInfo } from '@/components/AccountMenu'
import { type NavRole, titleFor } from './nav'

/** Top bar below 1024 px: brand mark, current section title, account menu. */
export function TopBar({ role, account }: { role: NavRole; account: AccountInfo }) {
  const path = usePathname() || ''
  const title = titleFor(role, path) ?? site.name
  return (
    <header className="app-topbar on-board">
      <Link href="/dashboard" className="topbar-home" aria-label={`${site.name} home`}>
        <BrandMark />
      </Link>
      <p className="topbar-title">{title}</p>
      <AccountMenu account={account} variant="topbar" />
    </header>
  )
}
