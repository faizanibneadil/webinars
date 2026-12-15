'use client'

import { type MutableRefObject, useCallback } from 'react'

import type { EndReason } from './LiveRoom'
import type { Panel } from './RoomPanel'
import { deviceErrorText } from './roomUtils'
import type { ToastFn } from './Toasts'
import { type Meeting, useMeetingEvent } from './useMeeting'

/** Room-level SDK events: leaving, device errors, autoplay, hands and chat badges. */
export function useRoomEvents({
  meeting,
  presenter,
  onExit,
  toast,
  endedRef,
  panelRef,
  setNeedsSound,
  setUnread,
  setSpeaker,
}: {
  meeting: Meeting
  presenter: boolean
  onExit: (reason: EndReason) => void
  toast: ToastFn
  endedRef: MutableRefObject<boolean>
  panelRef: MutableRefObject<Panel | null>
  setNeedsSound: (v: boolean) => void
  setUnread: (fn: (n: number) => number) => void
  setSpeaker: (peerId: string | null) => void
}) {
  useMeetingEvent(
    meeting.self,
    'roomLeft',
    useCallback(
      ({ state }: { state: string }) => {
        if (state === 'stageLeft') return
        if (endedRef.current || state === 'ended') return onExit('ended')
        if (state === 'kicked') return onExit('removed')
        if (state === 'disconnected' || state === 'failed') return onExit('disconnected')
        onExit('left')
      },
      [endedRef, onExit],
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
    meeting.participants,
    'activeSpeaker',
    useCallback(({ peerId }: { peerId: string }) => setSpeaker(peerId), [setSpeaker]),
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

  useMeetingEvent(
    meeting.chat,
    'chatUpdate',
    useCallback(() => {
      if (panelRef.current !== 'chat') setUnread((n) => n + 1)
    }, [panelRef, setUnread]),
  )
}
