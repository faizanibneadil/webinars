'use client'

import React, { useEffect, useRef, useState } from 'react'

import { type Meeting, MeetingProvider } from '@/components/LiveRoom/useMeeting'
import type { RecorderClass } from '@/services/liveClass/loadRecorderClass'

import { RecordedStage } from './RecordedStage'
import { startFilming } from './startFilming'

/**
 * The page RealtimeKit's cloud recorder opens and films. Whatever is on it ends up in the
 * video, so it shows the class stage edge to edge and nothing else: no controls, no messages.
 */
export function Recorder({ room, mock }: { room: RecorderClass; mock: boolean }) {
  const [meeting, setMeeting] = useState<Meeting | null>(null)
  const started = useRef(false)
  useEffect(() => {
    if (started.current) return
    started.current = true
    startFilming(room, mock).then(setMeeting, (err: unknown) =>
      console.error('The class recorder could not start', err),
    )
  }, [room, mock])

  return (
    // The stage and the whiteboard's sheet have round corners in the room; a video has none
    <div className="fixed inset-0 flex bg-board-2 *:rounded-none **:data-[slot=board-sheet]:rounded-none">
      {meeting ? (
        <MeetingProvider value={meeting}>
          <RecordedStage meeting={meeting} room={room} />
        </MeetingProvider>
      ) : null}
    </div>
  )
}
