'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

import { MSG_STAGE_STATE, MSG_STAGE_SYNC, PRESENTERS, isPresenterPreset } from '../types'
import { type Meeting, presenterPeerIds, useMeetingEvent } from '../useMeeting'
import { readSavedBubbles, saveBubbles } from './bubbleMemory'
import { type BubblePosition, type BubbleSlot, DEFAULT_BUBBLES, samePlace } from './bubblePosition'
import { type StagePart, type StageState, applyStageMessage, stageMessage } from './stageMessage'

/**
 * What every screen shows the same way on the stage: where the camera bubbles sit and which
 * image fills an empty stage. A teacher's change goes to everyone at once; whoever joins
 * later, or comes back after a connection drop, asks the teachers, and one of them (the
 * lowest peer id) answers. Teachers also keep the last spot in their tab, for when no
 * other teacher is there to answer after a reload. Messages count only when a teacher sent them.
 */
export function useStageState({
  meeting,
  roomId,
  presenter,
  image,
}: {
  meeting: Meeting
  roomId: number
  presenter: boolean
  image: string | null
}) {
  const [saved] = useState(() => (presenter ? readSavedBubbles(roomId) : null))
  const [state, setState] = useState<StageState>({
    bubbles: saved ?? DEFAULT_BUBBLES,
    image,
    top: 'coHost',
  })
  const stateRef = useRef(state)
  useEffect(() => {
    stateRef.current = state
    if (presenter) saveBubbles(roomId, state.bubbles)
  }, [state, presenter, roomId])

  const send = useCallback(
    (s: StageState, part: StagePart, to?: { participantIds: string[] }): void =>
      void meeting.participants
        .broadcastMessage(MSG_STAGE_STATE, stageMessage(s, part), to)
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
          if (lead === meeting.self.id) send(stateRef.current, '', { participantIds: [peerId] })
          return
        }
        if (!fromTeacher) return
        const next = applyStageMessage(stateRef.current, payload)
        if (!next) return
        stateRef.current = next
        setState(next)
      },
      [meeting, presenter, send],
    ),
  )

  // Ask the teachers where things are: on joining (or a reload), and after the SDK
  // reconnects by itself, since a move during the gap never reached us
  const ask = useCallback(
    (): void =>
      void meeting.participants
        .broadcastMessage(MSG_STAGE_SYNC, { at: Date.now() }, PRESENTERS)
        .catch((): undefined => undefined),
    [meeting],
  )
  useEffect(ask, [ask])
  // A teacher back from a reload, with no other teacher here: students who joined meanwhile
  // got no answer, so share the remembered spot (another teacher would answer instead)
  useEffect(() => {
    if (saved && presenterPeerIds(meeting).length === 0) send(stateRef.current, '')
  }, [saved, meeting, send])
  useMeetingEvent(
    meeting.self,
    'roomJoined',
    useCallback(
      (p?: { reconnected?: boolean }) => {
        if (p?.reconnected) ask()
      },
      [ask],
    ),
  )

  const change = useCallback(
    (patch: Partial<StageState>, part: StagePart) => {
      const next = { ...stateRef.current, ...patch }
      stateRef.current = next
      setState(next)
      send(next, part)
    },
    [send],
  )
  const moveBubble = useCallback(
    (slot: BubbleSlot, to: BubblePosition) => {
      const { bubbles } = stateRef.current
      if (!samePlace(to, bubbles[slot])) change({ bubbles: { ...bubbles, [slot]: to }, top: slot }, slot)
    },
    [change],
  )
  const setImage = useCallback((url: string | null) => change({ image: url }, 'image'), [change])

  return { ...state, moveBubble, setImage }
}
