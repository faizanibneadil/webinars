'use client'

import React from 'react'

import { panelStyles } from '../panelStyles'

/** A student with a raised hand. */
export type Who = { userId: string; peerId: string; name: string }

/** Let a raised hand speak (mic only: students never show video) or decline it. */
export function AllowControls({
  who,
  busy,
  onAllow,
  onDecline,
}: {
  who: Who
  busy: boolean
  onAllow: (who: Who) => void
  onDecline: (userId: string) => void
}) {
  return (
    <div className="flex flex-wrap items-center gap-2 pl-10">
      <button
        type="button"
        className={panelStyles.btnAccent}
        disabled={busy}
        aria-label={`Let ${who.name} speak`}
        onClick={() => onAllow(who)}
      >
        Let speak
      </button>
      <button
        type="button"
        className={panelStyles.btn}
        disabled={busy}
        aria-label={`Decline ${who.name}`}
        onClick={() => onDecline(who.userId)}
      >
        Decline
      </button>
    </div>
  )
}
