'use client'

import { type MutableRefObject, useCallback } from 'react'

import type { EndReason } from './phases'
import { deviceErrorText } from './roomUtils'
import type { ToastFn } from './Room/Toasts'
import { type Meeting, useMeetingEvent } from './useMeeting'

/** Room-level SDK events: leaving, reconnects, device errors, autoplay, hands and recording. */
export function useRoomEvents({
  meeting,
  presenter,
  onExit,
  toast,
  endedRef,
  setNeedsSound,
}: {
  meeting: Meeting
  presenter: boolean
  onExit: (reason: EndReason) => void
  toast: ToastFn
  endedRef: MutableRefObject<boolean>
  setNeedsSound: (v: boolean) => void
}) {
  useMeetingEvent(
    meeting.self,
    'roomLeft',
    useCallback(
      ({ state }: { state: string }) => {
        if (state === 'stageLeft') return
        if (endedRef.current || state === 'ended') return onExit('ended')
        if (state === 'kicked') return onExit('removed')
        // The SDK reconnects by itself (roomJoined follows, or 'failed' when it gives up).
        // Joining again here would put the same person in the class twice.
        if (state === 'disconnected') return
        if (state === 'failed') return onExit('disconnected')
        onExit('left')
      },
      [endedRef, onExit],
    ),
  )

  useMeetingEvent(
    meeting.self,
    'roomJoined',
    useCallback(
      (payload?: { reconnected?: boolean }) => {
        if (!payload?.reconnected) return
        toast('Reconnected.')
        // Teachers always stand on the stage; a new connection may start off it
        if (presenter && meeting.stage.status !== 'ON_STAGE')
          void meeting.stage.join().catch((): undefined => undefined)
      },
      [meeting, presenter, toast],
    ),
  )

  useMeetingEvent(
    meeting.self,
    'mediaPermissionError',
    useCallback(
      ({ kind, message }: { kind: string; message: string }) =>
        toast(deviceErrorText(kind, message), 'error'),
      [toast],
    ),
  )

  useMeetingEvent(
    meeting.self,
    'autoplayError',
    useCallback(() => setNeedsSound(true), [setNeedsSound]),
  )

  useMeetingEvent(
    meeting.stage,
    'stageRequestRejected',
    useCallback(() => toast('Your teacher did not take your question this time.'), [toast]),
  )

  useMeetingEvent(
    meeting.stage,
    'newStageRequest',
    useCallback(() => {
      if (presenter) toast('A student raised their hand.')
    }, [presenter, toast]),
  )

  // Also when nobody pressed Stop, so a teacher knows to press Record again
  useMeetingEvent(
    presenter ? meeting.recording : null,
    'recordingUpdate',
    useCallback(
      (state: string) => {
        if (state === 'IDLE') toast('Recording has stopped.')
      },
      [toast],
    ),
  )
}
