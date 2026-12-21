import React from 'react'

import { RoomScreen } from '@/components/LiveRoom/RoomScreen'
import { screenStyles } from '@/components/LiveRoom/RoomScreen/screenStyles'
import { Spinner } from '@/components/LiveRoom/RoomScreen/Spinner'

/**
 * Live room while the server checks access: the same dark room screen as the lobby and the
 * "Connecting" state, so there is no white flash before the room.
 */
export default function Loading() {
  return (
    <RoomScreen
      busy
      classTitle={<span aria-hidden className="block h-4 w-44 rounded bg-board-line" />}
    >
      <h1 className={screenStyles.heading}>Opening the class…</h1>
      <p className={screenStyles.text} role="status">
        Checking your seat. This takes a moment.
      </p>
      <Spinner />
    </RoomScreen>
  )
}
