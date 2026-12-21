'use client'

import React, { useState } from 'react'

import { panelStyles } from '../panelStyles'
import type { StageAllowance } from '../types'
import { type AllowChoice, toAllowance, type Who } from './allowance'
import { AllowSelect } from './AllowSelect'

/** Allow a raised hand with mic, camera or both, or decline it. */
export function AllowControls({
  who,
  busy,
  onAllow,
  onDecline,
}: {
  who: Who
  busy: boolean
  onAllow: (who: Who, a: StageAllowance) => void
  onDecline: (userId: string) => void
}) {
  const [choice, setChoice] = useState<AllowChoice>('audio')
  return (
    <div className="flex flex-wrap items-center gap-2 pl-10">
      <AllowSelect id={`allow-${who.userId}`} name={who.name} value={choice} onChange={setChoice} />
      <button
        type="button"
        className={panelStyles.btnAccent}
        disabled={busy}
        onClick={() => onAllow(who, toAllowance(choice))}
      >
        Allow
      </button>
      <button
        type="button"
        className={panelStyles.btn}
        disabled={busy}
        onClick={() => onDecline(who.userId)}
      >
        Decline
      </button>
    </div>
  )
}
