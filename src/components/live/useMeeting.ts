'use client'

import type RealtimeKitClient from '@cloudflare/realtimekit'
import { useEffect, useReducer } from 'react'

export type Meeting = RealtimeKitClient

type Listener = (...args: unknown[]) => void
type EmitterLike = {
  on: (event: string, fn: Listener) => unknown
  off: (event: string, fn: Listener) => unknown
}

/** Events that change what the room shows. Any of them re-renders the room. */
const WATCH: [(m: Meeting) => unknown, string[]][] = [
  [
    (m) => m.self,
    ['audioUpdate', 'videoUpdate', 'screenShareUpdate', 'roomJoined', 'deviceUpdate'],
  ],
  [
    (m) => m.participants.joined,
    [
      'participantJoined',
      'participantLeft',
      'participantsUpdate',
      'participantsCleared',
      'videoUpdate',
      'audioUpdate',
      'screenShareUpdate',
      'stageStatusUpdate',
    ],
  ],
  [(m) => m.participants, ['activeSpeaker']],
  [
    (m) => m.stage,
    ['stageStatusUpdate', 'stageAccessRequestUpdate', 'newStageRequest', 'stageRequestApproved'],
  ],
  [(m) => m.chat, ['chatUpdate']],
  [(m) => m.recording, ['recordingUpdate']],
  [(m) => m.plugins?.all, ['stateUpdate', 'pluginAdded', 'pluginDeleted']],
  [(m) => m.plugins?.active, ['pluginAdded', 'pluginDeleted']],
  [(m) => m.meta, ['socketConnectionUpdate', 'mediaConnectionUpdate']],
]

/**
 * Re-render whenever the meeting changes. Components read the meeting object directly
 * (meeting.self, meeting.participants.joined, ...) during render.
 */
export function useMeetingTick(meeting: Meeting | null): number {
  const [tick, bump] = useReducer((n: number) => n + 1, 0)
  useEffect(() => {
    if (!meeting) return
    const offs: (() => void)[] = []
    const fn: Listener = () => bump()
    for (const [pick, events] of WATCH) {
      let target: EmitterLike | undefined
      try {
        target = pick(meeting) as EmitterLike | undefined
      } catch {
        target = undefined
      }
      if (!target || typeof target.on !== 'function') continue
      for (const e of events) {
        target.on(e, fn)
        offs.push(() => target!.off(e, fn))
      }
    }
    return () => offs.forEach((off) => off())
  }, [meeting])
  return tick
}

/** Subscribe to one event of an SDK emitter for the life of the component. */
export function useMeetingEvent(
  target: unknown,
  event: string,
  handler: (...args: never[]) => void,
): void {
  useEffect(() => {
    const t = target as EmitterLike | null | undefined
    if (!t || typeof t.on !== 'function') return
    const fn = handler as unknown as Listener
    t.on(event, fn)
    return () => {
      t.off(event, fn)
    }
  }, [target, event, handler])
}
