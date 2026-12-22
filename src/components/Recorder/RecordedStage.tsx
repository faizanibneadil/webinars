'use client'

import React from 'react'

import { useClassBoard } from '@/components/LiveRoom/ClassBoard/useClassBoard'
import { RoomAudio } from '@/components/LiveRoom/RoomAudio'
import { Stage } from '@/components/LiveRoom/Stage'
import { useStageState } from '@/components/LiveRoom/Stage/useStageState'
import type { Meeting } from '@/components/LiveRoom/useMeeting'
import type { RecorderClass } from '@/services/liveClass/loadRecorderClass'

const noop = (): void => undefined

/** The stage as a student sees it, kept in step by the same class messages, and the class sound. */
export function RecordedStage({ meeting, room }: { meeting: Meeting; room: RecorderClass }) {
  const presenter = false
  const board = useClassBoard({ meeting, roomId: room.id, presenter, enabled: room.whiteboard })
  const stage = useStageState({ meeting, roomId: room.id, presenter, image: room.stageImage })
  return (
    <>
      <Stage
        presenter={presenter}
        board={board}
        hostId={room.hostId}
        bubbles={stage.bubbles}
        topBubble={stage.top}
        image={stage.image}
        onMoveBubble={noop}
      />
      <RoomAudio onBlocked={noop} />
    </>
  )
}
