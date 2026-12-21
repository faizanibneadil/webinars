'use client'

import React, { useEffect, useState } from 'react'

/** "in 4 s", counting down to `at`. */
export function Countdown({ at }: { at: number }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 250)
    return () => window.clearInterval(t)
  }, [])
  const s = Math.max(0, Math.ceil((at - now) / 1000))
  return <>{s ? `in ${s} s` : 'now'}</>
}
