'use client'

import React, { useEffect, useState } from 'react'

import { elapsed } from './roomUtils'
import { useMeetingObject } from './useMeeting'

/** The class clock. Ticks once a second on its own: nothing else re-renders for it. */
export function Elapsed() {
  const meeting = useMeetingObject()
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(t)
  }, [])
  const text = elapsed(meeting.meta?.meetingStartedTimestamp, now)
  return text ? <span>{text}</span> : null
}
