'use client'

import React from 'react'

import { UnsavedNotes } from './Notes/UnsavedNotes'
import { useNoteStore } from './Notes/useNoteStore'
import { Room } from './Room'
import { Lobby } from './RoomScreen/Lobby'
import { OutScreen } from './RoomScreen/OutScreen'
import { PhaseMessage } from './RoomScreen/PhaseMessage'
import { RoomScreen } from './RoomScreen'
import type { RoomClass, RoomRole } from './types'
import { useLiveRoomPhase } from './useLiveRoomPhase'

/**
 * The live class: lobby, waiting screens, the room itself and the screens after it.
 * The server page has already checked that this user may enter.
 */
export function LiveRoom({
  room,
  role,
  me,
  backHref,
  mock,
}: {
  room: RoomClass
  role: RoomRole
  me: { id: number; name: string }
  backHref: string
  mock: boolean
}) {
  const presenter = role === 'presenter'
  const { phase, status, devices, setDevices, connect, onExit } = useLiveRoomPhase({
    room,
    role,
    me,
    mock,
  })

  // Here and not in the room, so the notes outlive a reconnect
  const notes = useNoteStore(room.id)

  if (phase.kind === 'room') {
    return (
      <Room
        meeting={phase.meeting}
        room={room}
        role={role}
        mock={mock}
        notes={notes}
        onExit={onExit}
        notice={phase.notice}
      />
    )
  }

  return (
    <RoomScreen classTitle={room.title}>
      {phase.kind === 'lobby' ? (
        <Lobby
          presenter={presenter}
          status={status}
          startTime={room.startTime}
          devices={devices}
          setDevices={setDevices}
          onJoin={connect}
          mock={mock}
        />
      ) : phase.kind === 'out' ? (
        <OutScreen
          reason={phase.reason}
          presenter={presenter}
          backHref={backHref}
          onRejoin={connect}
        />
      ) : (
        <PhaseMessage
          phase={phase}
          startTime={room.startTime}
          backHref={backHref}
          onRetry={connect}
        />
      )}
      <UnsavedNotes store={notes} />
    </RoomScreen>
  )
}
