import Link from 'next/link'
import React from 'react'

import { Brand } from '@/components/Brand'

type Props = {
  /** Always show the solid header (pages without a dark hero) */
  solid?: boolean
}

/**
 * Public site header. A server component, the same for everyone (no session lookup): a
 * logged-in visitor who presses Log in lands on their dashboard. The solid background on
 * scroll comes from a CSS scroll-driven animation (site.css), with no client JavaScript.
 */
export function SiteHeader({ solid = false }: Props) {
  return (
    <header className="site-header" data-solid={solid}>
      <div className="container">
        <Brand />
        <nav className="nav" aria-label="Main">
          <Link className="nav-link hide-sm" href="/#classes">
            Classes
          </Link>
          <Link className="nav-link hide-sm" href="/#how-it-works">
            How it works
          </Link>
          <Link className="nav-link hide-sm" href="/#questions">
            Questions
          </Link>
          <Link className="nav-link" href="/login">
            Log in
          </Link>
          <Link className="btn btn-primary btn-sm nav-cta" href="/signup">
            Sign up
          </Link>
        </nav>
      </div>
    </header>
  )
}
