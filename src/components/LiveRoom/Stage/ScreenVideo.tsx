'use client'

import React, { useEffect, useRef } from 'react'

import type { Person } from '../people'
import { useMeetingObject } from '../useMeeting'
import { videoTargetOf } from './videoTarget'

/** The shared screen, bound with registerScreenshareVideoElement. Always mounted. */
export function ScreenVideo({ sharer }: { sharer: Person | null }) {
  const meeting = useMeetingObject()
  const ref = useRef<HTMLVideoElement>(null)
  const target = sharer ? videoTargetOf(meeting, sharer) : null
  useEffect(() => {
    const el = ref.current
    if (!el || !target?.registerScreenshareVideoElement) return
    target.registerScreenshareVideoElement(el)
    return () => {
      try {
        target.deregisterScreenshareVideoElement(el)
      } catch {
        /* participant already gone */
      }
      el.srcObject = null
    }
  }, [target])
  return (
    <video
      ref={ref}
      autoPlay
      playsInline
      muted
      className="absolute inset-0 block size-full bg-black object-contain"
    />
  )
}
