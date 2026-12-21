'use client'

import { type MutableRefObject, useCallback } from 'react'

import type { EndReason } from '@/components/LiveRoom'
import { deviceErrorText } from './roomUtils'
import type { ToastFn } from './Toasts'
import { type Meeting, useMeetingEvent } from './useMeeting'

/** Room-level SDK events: leaving, reconnects, device errors, autoplay and hands. */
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
        // LiveRoom tries to rejoin on its own before it shows "Connection lost"
        if (state === 'disconnected' || state === 'failed') return onExit('disconnected')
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
        if (payload?.reconnected) toast('Reconnected.')
      },
      [toast],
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
}
