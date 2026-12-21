'use client'

import React from 'react'

import { panelStyles } from '../panelStyles'
import type { Person } from '../people'

/** Teachers, for a student on stage (mic only): mute them or take them off the stage. */
export function StageControls({
  p,
  busy,
  onMute,
  onRemoveFromStage,
}: {
  p: Person
  busy: string | null
  onMute: (p: Person) => void
  onRemoveFromStage: (p: Person) => void
}) {
  return (
    <div className="flex flex-wrap items-center gap-2 pl-10">
      {p.audio ? (
        <button type="button" className={panelStyles.btn} onClick={() => onMute(p)}>
          Mute
        </button>
      ) : null}
      <button
        type="button"
        className={panelStyles.btn}
        disabled={busy === `stage-${p.userId}`}
        onClick={() => onRemoveFromStage(p)}
      >
        Remove from stage
      </button>
    </div>
  )
}
