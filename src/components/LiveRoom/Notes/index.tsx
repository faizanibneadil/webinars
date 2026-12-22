'use client'

import React, { useEffect, useSyncExternalStore } from 'react'

import { NOTE_MAX_LENGTH } from '@/lib/noteRules'

import { panelStyles } from '../panelStyles'
import type { NoteStore } from './noteStore'

/** A student's private notes for this class: one textarea that saves by itself. */
export function NotesPanel({ store }: { store: NoteStore }) {
  const { loaded, text, saved, error } = useSyncExternalStore(store.subscribe, store.get, store.get)

  useEffect(() => {
    void store.load()
    // Closing the panel, leaving the class or switching app: save without waiting
    const saveWhenHidden = () => {
      if (document.visibilityState === 'hidden') void store.flush()
    }
    document.addEventListener('visibilitychange', saveWhenHidden)
    return () => {
      document.removeEventListener('visibilitychange', saveWhenHidden)
      void store.flush()
    }
  }, [store])

  if (!loaded) {
    return (
      <div className={panelStyles.empty}>
        {error ? (
          <>
            <p className={panelStyles.error}>{error}</p>
            <button type="button" className={panelStyles.btn} onClick={() => void store.load()}>
              Try again
            </button>
          </>
        ) : (
          <p className="m-0">Loading your notes...</p>
        )}
      </div>
    )
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <textarea
        aria-label="My notes"
        aria-describedby="notes-status"
        value={text}
        maxLength={NOTE_MAX_LENGTH}
        placeholder="Write your notes here"
        onChange={(e) => store.setText(e.target.value)}
        className="min-h-0 w-full flex-1 resize-none bg-transparent p-4 text-base leading-relaxed placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand"
      />
      <p
        id="notes-status"
        role="status"
        className={`shrink-0 border-t border-border px-4 py-2 ${error ? panelStyles.error : panelStyles.note}`}
      >
        {error
          ? `Not saved. ${error}`
          : !saved
            ? 'Saving...'
            : text
              ? 'Saved. Only you can see your notes.'
              : 'Only you can see your notes.'}
      </p>
    </div>
  )
}
