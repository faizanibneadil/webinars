'use client'

import { Hand } from 'lucide-react'
import React from 'react'

import { panelStyles } from '../panelStyles'
import type { StageAllowance } from '../types'
import { useHands, useMeetingObject } from '../useMeeting'
import { AllowControls } from './AllowControls'
import type { Who } from './allowance'
import { PersonAvatar } from './PersonAvatar'

/** Teachers: raised hands, each with Allow (mic, camera or both) and Decline. */
export function HandsPanel({
  busy,
  onAllow,
  onDecline,
}: {
  busy: string | null
  onAllow: (who: Who, a: StageAllowance) => void
  onDecline: (userId: string) => void
}) {
  const requests = useHands(useMeetingObject())
  if (!requests.length) {
    return (
      <div className={panelStyles.empty}>
        <Hand aria-hidden />
        <p className="m-0 max-w-[28ch]">
          No raised hands. When a student raises their hand, it shows up here.
        </p>
      </div>
    )
  }
  return (
    <div className={panelStyles.scroll}>
      <ul className={panelStyles.list}>
        {requests.map((r) => (
          <li key={r.userId} className={`${panelStyles.row} bg-warning-bg`}>
            <div className="flex min-w-0 items-center gap-2">
              <PersonAvatar name={r.displayName} />
              <span className="min-w-0 flex-1 font-medium break-words">{r.displayName}</span>
              <Hand className="size-4 shrink-0 text-warning" aria-label="Hand raised" />
            </div>
            <AllowControls
              who={{ userId: r.userId, peerId: r.peerId, name: r.displayName }}
              busy={busy === `allow-${r.userId}`}
              onAllow={onAllow}
              onDecline={onDecline}
            />
          </li>
        ))}
      </ul>
    </div>
  )
}
