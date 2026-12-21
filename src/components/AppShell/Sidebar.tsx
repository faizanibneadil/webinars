import React from 'react'

import { Brand } from '@/components/Brand'
import { AccountMenu, type AccountInfo } from '@/components/AccountMenu'
import { type Badges, type NavRole, sidebarFor, tooltipFor } from './nav'
import { NavCount } from './NavCount'
import { NavIcon } from './NavIcon'
import { NavLink } from './NavLink'

/** Desktop sidebar (>= 1024 px; icon rail at 1024-1279 px). */
export function Sidebar({
  role,
  badges,
  account,
}: {
  role: NavRole
  badges: Badges
  account: AccountInfo
}) {
  const groups = sidebarFor(role)
  return (
    <aside className="app-sidebar on-board">
      <div className="sidebar-brand">
        <Brand href="/dashboard" />
      </div>
      <nav className="sidebar-nav" aria-label="Main">
        {groups.map((g, gi) => {
          const labelId = g.label ? `nav-group-${gi}` : undefined
          return (
            <div className="nav-section" key={g.label ?? gi}>
              {g.label ? (
                <p className="nav-group-label" id={labelId}>
                  {g.label}
                </p>
              ) : null}
              <ul className="nav-group" aria-labelledby={labelId}>
                {g.items.map((item) => (
                  <li key={item.href}>
                    <NavLink
                      className="nav-item"
                      href={item.href}
                      exact={item.exact}
                      also={item.also}
                      title={tooltipFor(item, g.label)}
                    >
                      <NavIcon name={item.icon} />
                      <span className="nav-label">{item.label}</span>
                      <NavCount n={item.badge ? badges[item.badge] : 0} />
                    </NavLink>
                  </li>
                ))}
              </ul>
            </div>
          )
        })}
      </nav>
      <div className="sidebar-account">
        <AccountMenu account={account} variant="sidebar" />
      </div>
    </aside>
  )
}
