'use client'

import React from 'react'

// Last-resort error screen, used only when the site's root layout itself fails (an error
// inside a page uses (frontend)/error.tsx instead). It replaces the whole document, so it
// carries its own <html>, <body> and styles.
export default function GlobalError({ reset }: { error: Error; reset: () => void }) {
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: '100vh',
          display: 'grid',
          placeItems: 'center',
          background: '#0e2a22',
          color: '#f4f1e8',
          fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
          textAlign: 'center',
          padding: '2rem',
        }}
      >
        <main style={{ maxWidth: 520 }}>
          <h1 style={{ fontSize: '1.75rem', margin: '0 0 0.75rem' }}>Something went wrong</h1>
          <p style={{ margin: '0 0 1.5rem', opacity: 0.85, lineHeight: 1.5 }}>
            The page could not load. Please try again in a moment.
          </p>
          <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'center' }}>
            <button
              type="button"
              onClick={() => reset()}
              style={{
                background: '#ffc83d',
                color: '#0e2a22',
                border: 0,
                borderRadius: 999,
                padding: '0.7rem 1.4rem',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Try again
            </button>
            {/* Plain link: a full page load gives the app a clean start */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a
              href="/dashboard"
              style={{
                color: '#f4f1e8',
                border: '1px solid rgba(244,241,232,0.4)',
                borderRadius: 999,
                padding: '0.7rem 1.4rem',
                textDecoration: 'none',
                fontWeight: 600,
              }}
            >
              Go to my dashboard
            </a>
          </div>
        </main>
      </body>
    </html>
  )
}
