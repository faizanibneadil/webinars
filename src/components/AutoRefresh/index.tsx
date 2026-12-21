'use client'

import { useRouter } from 'next/navigation'
import { useEffect } from 'react'

/**
 * Re-reads the page from the server every few seconds while the tab is visible, so a
 * class that goes live shows its Join button without a manual reload.
 */
export function AutoRefresh({ seconds = 30 }: { seconds?: number }): null {
  const router = useRouter()
  useEffect(() => {
    const tick = () => {
      if (document.visibilityState === 'visible') router.refresh()
    }
    const timer = window.setInterval(tick, seconds * 1000)
    document.addEventListener('visibilitychange', tick)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [router, seconds])
  return null
}
