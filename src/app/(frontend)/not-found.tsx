import Link from 'next/link'
import React from 'react'

import { Brand } from '@/components/site/Brand'

/** Friendly "not found" page for the site (a class, course or recording that does not exist). */
export default function NotFound() {
  return (
    <main className="status-page on-board">
      <Brand />
      <h1>We could not find that page</h1>
      <p>The link may be old, or the class was removed. Head back and pick it from your list.</p>
      <Link className="btn btn-primary" href="/dashboard">
        Go to my dashboard
      </Link>
    </main>
  )
}
