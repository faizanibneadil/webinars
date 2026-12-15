import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

// Any URL that matches no other route lands here and gets the branded not-found page
// ((frontend)/not-found.tsx). Without this, the app's two root layouts (site + Payload)
// mean Next.js shows its plain built-in 404 for unknown URLs.
export const metadata: Metadata = { title: 'Page not found' }

export default function Missing() {
  notFound()
}
