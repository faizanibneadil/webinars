'use client'

import React from 'react'

import { IconRec } from './icons'

/** Class title, clock, head count, recording and connection state. */
export function RoomHeader({
  title,
  timer,
  count,
  viewers,
  recState,
  socket,
}: {
  title: string
  timer: string | null
  count: number
  /** Students in the class (shown to presenters only), or null */
  viewers: number | null
  recState: string
  socket: string
}) {
  const recording = recState === 'RECORDING' || recState === 'STOPPING'
  return (
    <header className="room-top">
      <div className="room-title">
        <h1 title={title}>{title}</h1>
        <p>
          {timer ? <span>{timer}</span> : null}
          <span>{count} in class</span>
          {viewers !== null ? <span className="hide-sm-text">{viewers} students</span> : null}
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
        ) : null}
      </div>
    </header>
  )
}
