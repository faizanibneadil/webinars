import Link from 'next/link'
import React from 'react'

import { site } from '@/lib/site'

import { Brand } from '@/components/Brand'

export const SiteFooter = () => (
  <footer className="site-footer on-board">
    <div className="container">
      <div className="footer-id">
        <Brand />
        <p>
          Free live classes
          {site.teacherName ? ` by ${site.teacherName}` : ''}
          {site.subjects ? ` in ${site.subjects}` : ''}.
        </p>
      </div>
      <nav aria-label="Footer">
        <Link href="/#classes">Classes</Link>
        <Link href="/#how-it-works">How it works</Link>
        <Link href="/#questions">Questions</Link>
        <Link href="/login">Log in</Link>
        <Link href="/signup">Sign up</Link>
        <Link href="/become-a-teacher">Become a teacher</Link>
        {site.contactUrl ? <a href={site.contactUrl}>Contact</a> : null}
      </nav>
      <p className="footer-legal">
        © {new Date().getFullYear()} {site.name}
      </p>
    </div>
  </footer>
)
