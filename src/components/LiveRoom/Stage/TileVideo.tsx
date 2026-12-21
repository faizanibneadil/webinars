'use client'

import React, { useEffect, useRef } from 'react'

import { cn } from '@/lib/utils'

import type { Person } from '../people'
import { useMeetingObject } from '../useMeeting'
import { videoTargetOf } from './videoTarget'

/**
 * A participant's camera. The SDK binds the element (registerVideoElement) and keeps it
 * playing across track changes and reconnects. The element stays mounted while the tile
 * lives; with the camera off it is hidden, not removed.
 */
export function TileVideo({ person }: { person: Person }) {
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
      hidden={!person.video}
      className={cn('block size-full bg-black object-cover', person.isSelf && '-scale-x-100')}
    />
  )
}
