'use client'

import { useEffect, useState } from 'react'

import { useServerActions } from '@/providers/ServerActions'
import { unwrap } from '@/utilities/unwrap'

import { createNoteStore, type NoteStore } from './noteStore'

/** The student's note for this class, kept for as long as the live page is open. */
export function useNoteStore(roomId: number): NoteStore {
  const { notes } = useServerActions()
  const [store] = useState(() =>
    createNoteStore({
      load: async () => (await unwrap(notes.load(roomId))).text,
      save: (text) => unwrap(notes.save(roomId, text)),
    }),
  )
  useEffect(() => {
    store.start()
    // Reloading or closing the tab within a moment of typing, or while offline: save now, and
    // let the browser ask first
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (store.get().saved) return
      void store.flush()
      e.preventDefault()
    }
    // Switching app or tab: save without waiting. Coming back: try again what could not be
    // saved, for example after logging in again in another tab
    const onVisibilityChange = (): void => void store.flush()
    window.addEventListener('beforeunload', onBeforeUnload)
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload)
      document.removeEventListener('visibilitychange', onVisibilityChange)
      store.stop()
    }
  }, [store])
  return store
}
