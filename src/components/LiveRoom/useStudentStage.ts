'use client'

import { type MutableRefObject, useCallback, useEffect, useRef } from 'react'

import { errorText } from './roomUtils'
import type { ToastFn } from './Room/Toasts'
import { MSG_CLASS_ENDED, isPresenterPreset } from './types'
import { type Meeting, useMeetingEvent } from './useMeeting'

/**
 * A student's way onto the stage and off it. A teacher allowing a raised hand lets the student
 * speak: they step up with the mic on. Students never send video (their preset does not allow
 * it), so there is nothing else to switch on or police here.
 * Also notes a teacher's "class ended" message, so leaving shows the right screen.
 */
export function useStudentStage({
  meeting,
  presenter,
  toast,
  endedRef,
  myStage,
}: {
  meeting: Meeting
  presenter: boolean
  toast: ToastFn
  endedRef: MutableRefObject<boolean>
  /** Your stage status */
  myStage: string
}) {
  const leavingRef = useRef(false)
  const onStageRef = useRef(false)

  useMeetingEvent(
    meeting.participants,
    'broadcastedMessage',
    useCallback(
      ({ type, peerId }: { type: string; peerId: string }) => {
        if (type !== MSG_CLASS_ENDED) return
        // Only teachers may end the class (a student could send this from the console)
        try {
          if (!isPresenterPreset(meeting.participants.joined.get(peerId)?.presetName)) return
        } catch {
          return
        }
        endedRef.current = true
      },
      [endedRef, meeting],
    ),
  )

  useMeetingEvent(
    meeting.stage,
    'stageStatusUpdate',
    useCallback(
      (status: string) => {
        if (presenter) return
        // The teacher said yes: step onto the stage
        if (status === 'ACCEPTED_TO_JOIN_STAGE') {
          void meeting.stage.join().catch((err: unknown) => toast(errorText(err), 'error'))
        }
        if (status === 'OFF_STAGE' && leavingRef.current === false && onStageRef.current) {
          toast('You are back in the audience.')
        }
        leavingRef.current = false
      },
      [meeting, presenter, toast],
    ),
  )

  // Just stepped on stage: the mic goes on
  useEffect(() => {
    if (presenter) return
    const onStage = myStage === 'ON_STAGE'
    if (onStage && !onStageRef.current) {
      toast('You are on stage. Your mic is on.')
      meeting.self.enableAudio().catch((): undefined => undefined)
    }
    onStageRef.current = onStage
  }, [meeting, myStage, presenter, toast])

  return { leavingRef }
}
