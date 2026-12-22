'use client'

import React, { useSyncExternalStore } from 'react'

import { screenStyles } from '../RoomScreen/screenStyles'
import type { NoteStore } from './noteStore'

/** Outside the room: says so while the last notes are not saved, because leaving loses them. */
export function UnsavedNotes({ store }: { store: NoteStore }) {
  const { saved, error } = useSyncExternalStore(store.subscribe, store.get, store.get)
  if (saved) return null
  if (!error) return <p className={screenStyles.text}>Saving your notes...</p>
  return (
    <div className="grid justify-items-center gap-2 rounded-lg border border-marigold px-5 py-4">
      <p className="m-0">
        <strong>Your last notes are not saved.</strong> {error} If you leave this page now, you
        will lose them.
      </p>
      <button type="button" className={screenStyles.link} onClick={() => void store.flush()}>
        Save notes again
      </button>
    </div>
  )
}
