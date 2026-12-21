'use client'

import { WifiOff } from 'lucide-react'
import React, { memo } from 'react'

import { Elapsed } from '../Elapsed'
import {
  useConnection,
  useMeetingObject,
  useNetworkScore,
  useParticipantCount,
  useRecording,
} from '../useMeeting'

/** Below this upload score (0-10) the chip says the connection is weak. */
const WEAK_SCORE = 5

const pill =
  'inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full bg-board/80 px-2.5 text-xs font-semibold backdrop-blur-sm'

/**
 * Top left of the stage, in place of a header: class title, clock, head count, recording
 * and connection state.
 */
export const StatusChip = memo(function StatusChip({ title }: { title: string }) {
  const meeting = useMeetingObject()
  const { total } = useParticipantCount(meeting)
  const recState = useRecording(meeting)
  const socket = useConnection(meeting)
  const score = useNetworkScore(meeting)
  const recording = recState === 'RECORDING' || recState === 'STOPPING'
  const connection =
    socket !== 'connected'
      ? socket === 'failed'
        ? 'Connection lost'
        : 'Reconnecting…'
      : score !== null && score < WEAK_SCORE
        ? 'Weak connection'
        : null
  return (
    <div className="pointer-events-none absolute top-2 right-2 left-2 z-10 flex min-w-0 flex-wrap items-center gap-1.5 text-chalk">
      <p className={`${pill} min-w-0 max-w-full`} title={title}>
        <span className="truncate">{title}</span>
        <span aria-hidden className="text-chalk-muted">
          ·
        </span>
        <span className="shrink-0 whitespace-nowrap text-chalk-muted tabular-nums">
          <Elapsed />
        </span>
        <span className="sr-only">,</span>
        <span className="shrink-0 whitespace-nowrap text-chalk-muted">{total} in class</span>
      </p>
      {/* Announced when they change; the title pill is not, as its clock ticks every second */}
      <div aria-live="polite" className="flex flex-wrap items-center gap-1.5">
        {recState !== 'IDLE' ? (
          <p className={pill}>
            <span
              aria-hidden
              className={`size-2 rounded-full ${recording ? 'bg-red-500 motion-safe:animate-pulse' : 'bg-chalk-muted'}`}
            />
            {recState === 'STARTING'
              ? 'Starting recording'
              : recState === 'STOPPING'
                ? 'Stopping'
                : 'Recording'}
          </p>
        ) : null}
        {connection ? (
          <p
            className={`${pill} text-marigold`}
            title={score !== null ? `Upload quality ${score} of 10` : undefined}
          >
            <WifiOff className="size-3.5" aria-hidden />
            {connection}
          </p>
        ) : null}
      </div>
    </div>
  )
})
