'use client'

import Link from 'next/link'
import React from 'react'

import { Brand } from '@/components/site/Brand'

/** Shown when a page fails to load (for example a short network or database hiccup). */
export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="status-page on-board">
      <Brand />
      <h1>Something went wrong</h1>
      <p>This page did not load. Please try again in a moment.</p>
      <div className="inline-actions" style={{ justifyContent: 'center' }}>
        <button type="button" className="btn btn-primary" onClick={() => reset()}>
          Try again
        </button>
        <Link className="btn btn-ghost" href="/dashboard">
          Dashboard
        </Link>
      </div>
    </main>
  )
}
