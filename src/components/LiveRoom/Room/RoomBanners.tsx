'use client'

import { Volume2 } from 'lucide-react'
import React from 'react'

import { useConnection, useMeetingObject } from '../useMeeting'

const banner =
  'pointer-events-auto max-w-full rounded-full px-4 py-2 text-center text-sm font-semibold shadow-lg'
const action = `${banner} bg-marigold text-on-marigold hover:bg-marigold-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-chalk`

/** "Your connection dropped" while the SDK reconnects. */
function ConnectionBanner() {
  const socket = useConnection(useMeetingObject())
  if (socket !== 'reconnecting' && socket !== 'disconnected') return null
  return (
    <p role="status" className={`${banner} bg-board-2 text-chalk ring-1 ring-board-line`}>
      Your connection dropped. Reconnecting you to the class…
    </p>
  )
}

/**
 * Notes floating over the top of the stage: connection dropped, students waiting to join
 * (teachers, while People is closed), class sound blocked by the browser.
 */
export function RoomBanners({
  waiting,
  onOpenPeople,
  needsSound,
  onEnableSound,
}: {
  /** Students waiting to join; 0 hides the note */
  waiting: number
  onOpenPeople: () => void
  needsSound: boolean
  onEnableSound: () => void
}) {
  return (
    <div className="pointer-events-none absolute inset-x-2 top-11 z-10 flex flex-col items-center gap-2">
      <ConnectionBanner />
      {waiting ? (
        <button type="button" className={action} onClick={onOpenPeople}>
          {waiting === 1 ? '1 student is' : `${waiting} students are`} waiting to join. Review
        </button>
      ) : null}
      {needsSound ? (
        <button
          type="button"
          className={`${action} inline-flex items-center gap-2`}
          onClick={onEnableSound}
        >
          <Volume2 className="size-4 shrink-0" aria-hidden />
          Your browser blocked the class sound. Tap here to turn it on
        </button>
      ) : null}
    </div>
  )
}
