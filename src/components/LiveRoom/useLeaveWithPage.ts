'use client'

import { type MutableRefObject, useEffect, useRef } from 'react'

import { leaveQuietly } from './joinFlow'
import type { Prepared } from './useLiveRoomPhase'

/**
 * Leave the meeting when the tab closes (pagehide runs where unmount does not) or the page
 * goes away; drop a prepared client that was never used. Returns whether the page is gone, so
 * a join still under way does not enter a class nobody is looking at.
 */
export function useLeaveWithPage({
  dropMeeting,
  preparedRef,
}: {
  dropMeeting: () => void
  preparedRef: MutableRefObject<Prepared | null>
}): MutableRefObject<boolean> {
  const goneRef = useRef(false)
  useEffect(() => {
    goneRef.current = false
    // Back/forward cache: a restored page holds a room we already left, so load it fresh
    const onShow = (e: PageTransitionEvent) => {
      if (e.persisted) window.location.reload()
    }
    window.addEventListener('pagehide', dropMeeting)
    window.addEventListener('pageshow', onShow)
    return () => {
      window.removeEventListener('pagehide', dropMeeting)
      window.removeEventListener('pageshow', onShow)
      goneRef.current = true
      dropMeeting()
      void preparedRef.current?.meeting.then(leaveQuietly, (): undefined => undefined)
      preparedRef.current = null
    }
  }, [dropMeeting, preparedRef])
  return goneRef
}
