'use client'

import Link from 'next/link'
import React, { useEffect, useState } from 'react'

import { Brand } from './Brand'

type Props = {
  /** Path of the logged-in user's dashboard, or null when logged out */
  dashboardHref: string | null
  /** Always show the solid header (pages without a dark hero) */
  solid?: boolean
}

export function SiteHeader({ dashboardHref, solid = false }: Props) {
  const [scrolled, setScrolled] = useState(false)

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  return (
    <header className="site-header" data-scrolled={scrolled} data-solid={solid}>
      <div className="container">
        <Brand />
        <nav className="nav" aria-label="Main">
          <Link className="nav-link hide-sm" href="/#features">
            Features
          </Link>
          <Link className="nav-link hide-sm" href="/#how-it-works">
            How it works
          </Link>
          {dashboardHref ? (
            <Link className="btn btn-primary btn-sm btn-pill" href={dashboardHref}>
              My dashboard
            </Link>
          ) : (
            <>
              <Link className="nav-link" href="/login">
                Log in
              </Link>
              <Link className="btn btn-primary btn-sm btn-pill" href="/signup">
                Sign up
              </Link>
            </>
          )}
        </nav>
      </div>
    </header>
  )
}
