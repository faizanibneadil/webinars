import type { Metadata, Viewport } from 'next'
import { Bricolage_Grotesque, Inter } from 'next/font/google'
import React from 'react'

import { serverActions } from '@/actions'
import { ServerActionsProvider } from '@/components/actions/ServerActionsProvider'
import { site } from '@/lib/site'

import './styles.css'

const display = Bricolage_Grotesque({
  subsets: ['latin'],
  weight: ['600', '700', '800'],
  variable: '--font-bricolage',
  display: 'swap',
})

const body = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
  // Only the display font (the h1, the LCP element) is preloaded; body text can swap in
  preload: false,
})

export const metadata: Metadata = {
  metadataBase: new URL(site.url),
  title: { default: `${site.name}: free live online classes`, template: `%s | ${site.name}` },
  description: site.description,
  applicationName: site.name,
  openGraph: {
    type: 'website',
    siteName: site.name,
    locale: 'en',
    title: `${site.name}: free live online classes`,
    description: site.description,
  },
  twitter: {
    card: 'summary_large_image',
    title: `${site.name}: free live online classes`,
    description: site.description,
  },
}

export const viewport: Viewport = {
  themeColor: '#0e2a22',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable}`}>
      <body>
        <ServerActionsProvider actions={serverActions}>{children}</ServerActionsProvider>
      </body>
    </html>
  )
}
