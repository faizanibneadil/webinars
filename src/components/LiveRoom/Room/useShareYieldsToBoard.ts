'use client'

import { useEffect, useRef } from 'react'

import type { Meeting } from '../useMeeting'

/**
 * The stage shows one main thing. When another teacher opens the whiteboard while you share
 * your screen, your share stops (the SDK cannot stop someone else's share, so each teacher's
 * own client does it). Only when the board opens, so sharing again later works.
 */
export function useShareYieldsToBoard(
  meeting: Meeting,
  presenter: boolean,
  boardOpen: boolean,
  sharing: boolean,
) {
  const open = presenter && boardOpen
  const wasOpen = useRef(open)
  useEffect(() => {
    const opened = open && !wasOpen.current
    wasOpen.current = open
    if (opened && sharing) void meeting.self.disableScreenShare().catch((): undefined => undefined)
  }, [open, sharing, meeting])
}
