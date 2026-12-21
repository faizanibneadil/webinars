'use client'

import React from 'react'

import { panelStyles } from '../panelStyles'
import type { Person } from '../people'
import type { StageAllowance } from '../types'
import { fromAllowance, toAllowance, type Who } from './allowance'
import { AllowSelect } from './AllowSelect'

/** Teachers, for a student on stage: change what they may use, mute, stop camera, take off. */
export function StageControls({
  p,
  allowance,
  busy,
  onAllow,
  onMute,
  onStopCam,
  onRemoveFromStage,
}: {
  p: Person
  allowance?: StageAllowance
  busy: string | null
  onAllow: (who: Who, a: StageAllowance) => void
  onMute: (p: Person) => void
  onStopCam: (p: Person) => void
  onRemoveFromStage: (p: Person) => void
}) {
  return (
    <div className="flex flex-wrap items-center gap-2 pl-10">
      <AllowSelect
        id={`stage-${p.userId}`}
        name={p.name}
        value={fromAllowance(allowance)}
        disabled={busy === `allow-${p.userId}`}
        onChange={(c) => onAllow(p, toAllowance(c))}
      />
      {p.audio ? (
        <button type="button" className={panelStyles.btn} onClick={() => onMute(p)}>
          Mute
        </button>
      ) : null}
      {p.video ? (
        <button type="button" className={panelStyles.btn} onClick={() => onStopCam(p)}>
          Stop camera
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
