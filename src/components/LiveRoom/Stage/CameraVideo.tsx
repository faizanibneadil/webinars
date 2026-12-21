'use client'

import React, { useEffect, useRef } from 'react'

import { cn } from '@/lib/utils'

import type { Person } from '../people'
import { useMeetingObject } from '../useMeeting'
import { videoTargetOf } from './videoTarget'

/**
 * A teacher's camera. The SDK binds the element (registerVideoElement) and keeps it playing
 * across track changes and reconnects, so the element stays mounted while the bubble lives,
 * also when it grows to fill the stage.
 */
export function CameraVideo({ person, className }: { person: Person; className?: string }) {
  const meeting = useMeetingObject()
  const ref = useRef<HTMLVideoElement>(null)
  const target = videoTargetOf(meeting, person)
  useEffect(() => {
    const el = ref.current
    if (!el || !target?.registerVideoElement) return
    // Self: a local preview (not added to picture-in-picture)
    target.registerVideoElement(el, person.isSelf || undefined)
    return () => {
      try {
        target.deregisterVideoElement(el, person.isSelf || undefined)
      } catch {
        /* participant already gone */
      }
    }
  }, [target, person.isSelf])
  return (
    <video
      ref={ref}
      autoPlay
      playsInline
      muted
      className={cn('block size-full bg-black', person.isSelf && '-scale-x-100', className)}
    />
  )
}
