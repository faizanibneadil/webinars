'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

import { MSG_STAGE_STATE, MSG_STAGE_SYNC, PRESENTERS, isPresenterPreset } from '../types'
import { type Meeting, presenterPeerIds, useMeetingEvent } from '../useMeeting'
import { type BubblePosition, DEFAULT_BUBBLE, readBubble } from './bubblePosition'

export type StageState = { bubble: BubblePosition; image: string | null }

/** Only our own uploaded images (a presenter's message could carry any address). */
const readImage = (v: unknown): string | null | undefined =>
  v === '' ? null : typeof v === 'string' && v.startsWith('/api/media/') ? v : undefined

/**
 * What every screen shows the same way on the stage: where the camera bubble sits and which
 * image fills an empty stage. A teacher's change goes to everyone at once; whoever joins
 * later asks the teachers, and one of them (the lowest peer id) answers.
 * Messages count only when a teacher sent them.
 */
export function useStageState(meeting: Meeting, presenter: boolean, image: string | null) {
  const [state, setState] = useState<StageState>({ bubble: DEFAULT_BUBBLE, image })
  const stateRef = useRef(state)
  useEffect(() => {
    stateRef.current = state
  }, [state])

  const send = useCallback(
    (s: StageState, to?: { participantIds: string[] }): void =>
      void meeting.participants
        .broadcastMessage(MSG_STAGE_STATE, { ...s.bubble, image: s.image ?? '' }, to)
        .catch((): undefined => undefined),
    [meeting],
  )

  useMeetingEvent(
    meeting.participants,
    'broadcastedMessage',
    useCallback(
      ({
        type,
        payload,
        peerId,
      }: {
        type: string
        payload: Record<string, unknown>
        peerId: string
      }) => {
        if (type !== MSG_STAGE_STATE && type !== MSG_STAGE_SYNC) return
        let fromTeacher = false
        try {
          fromTeacher = isPresenterPreset(meeting.participants.joined.get(peerId)?.presetName)
        } catch {
          /* sender already gone */
        }
        if (type === MSG_STAGE_SYNC) {
          if (!presenter) return
          // One answer per question: the teacher with the lowest peer id, the asker aside
          const lead = [meeting.self.id, ...presenterPeerIds(meeting)]
            .filter((id) => id !== peerId)
            .sort()[0]
          if (lead === meeting.self.id) send(stateRef.current, { participantIds: [peerId] })
          return
        }
        if (!fromTeacher) return
        const bubble = readBubble(payload.x, payload.y)
        const img = readImage(payload.image)
        if (!bubble || img === undefined) return
        setState({ bubble, image: img })
      },
      [meeting, presenter, send],
    ),
  )

  // Just joined (or reloaded): ask the teachers where things are
  useEffect(() => {
    void meeting.participants
      .broadcastMessage(MSG_STAGE_SYNC, { at: Date.now() }, PRESENTERS)
      .catch((): undefined => undefined)
  }, [meeting])

  const change = useCallback(
    (patch: Partial<StageState>) => {
      const next = { ...stateRef.current, ...patch }
      stateRef.current = next
      setState(next)
      send(next)
    },
    [send],
  )
  const moveBubble = useCallback((bubble: BubblePosition) => change({ bubble }), [change])
  const setImage = useCallback((url: string | null) => change({ image: url }), [change])

  return { ...state, moveBubble, setImage }
}
