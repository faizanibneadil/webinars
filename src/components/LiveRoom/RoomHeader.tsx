'use client'

import React, { memo } from 'react'

import { Elapsed } from './Elapsed'
import { IconRec } from './icons'
import {
  useConnection,
  useMeetingObject,
  useNetworkScore,
  useParticipantCount,
  useRecording,
} from './useMeeting'

/** Below this upload score (0-10) the header says the connection is weak. */
const WEAK_SCORE = 5

/** Class title, clock, head count, recording, connection and network state. */
export const RoomHeader = memo(function RoomHeader({
  title,
  presenter,
}: {
  title: string
  presenter: boolean
}) {
  const meeting = useMeetingObject()
  const { total, students } = useParticipantCount(meeting)
  const recState = useRecording(meeting)
  const socket = useConnection(meeting)
  const score = useNetworkScore(meeting)
  const recording = recState === 'RECORDING' || recState === 'STOPPING'
  return (
    <header className="room-top">
      <div className="room-title">
        <h1 title={title}>{title}</h1>
        <p>
          <Elapsed />
          <span>{total} in class</span>
          {presenter ? <span className="hide-sm-text">{students} students</span> : null}
        </p>
      </div>
      <div className="room-status" aria-live="polite">
        {recState !== 'IDLE' ? (
          <span className={`room-rec${recording ? ' is-on' : ''}`}>
            <IconRec width={18} height={18} />
            {recState === 'STARTING'
              ? 'Starting recording'
              : recState === 'STOPPING'
                ? 'Stopping'
                : 'Recording'}
          </span>
        ) : null}
        {socket !== 'connected' ? (
          <span className="room-conn">
            {socket === 'failed' ? 'Connection lost' : 'Reconnecting…'}
          </span>
        ) : score !== null && score < WEAK_SCORE ? (
          <span className="room-conn" title={`Upload quality ${score} of 10`}>
            Weak connection
          </span>
        ) : null}
      </div>
    </header>
  )
})

/** "Your connection dropped" banner while the SDK reconnects. */
export function ConnectionBanner() {
  const meeting = useMeetingObject()
  const socket = useConnection(meeting)
  if (socket !== 'reconnecting' && socket !== 'disconnected') return null
  return (
    <div className="room-banner" role="status">
      Your connection dropped. Reconnecting you to the class…
    </div>
  )
}
