'use client'

import { useEffect } from 'react'

/**
 * Sets the browser tab title from inside a component. Used by the not-found page: when a
 * page calls notFound(), Next.js keeps that page's own title (for example "Class").
 */
export function PageTitle({ title }: { title: string }): null {
  useEffect(() => {
    document.title = title
  }, [title])
  return null
}
