import Link from 'next/link'
import React from 'react'

import { Brand } from './Brand'

export const SiteFooter = () => (
  <footer className="site-footer on-board">
    <div className="container">
      <Brand />
      <nav aria-label="Footer">
        <Link href="/#features">Features</Link>
        <Link href="/#how-it-works">How it works</Link>
        <Link href="/login">Log in</Link>
        <Link href="/signup">Sign up</Link>
      </nav>
    </div>
  </footer>
)
