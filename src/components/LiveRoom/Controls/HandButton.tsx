'use client'

import { ArrowDownToLine, Hand } from 'lucide-react'
import React from 'react'

import { ControlButton } from './ControlButton'

/** Students: raise or lower the hand, or step down once on stage. */
export function HandButton({
  myStage,
  busy,
  onRaise,
  onLower,
  onLeaveStage,
  variant,
}: {
  /** The student's RealtimeKit stage status */
  myStage: string
  busy: boolean
  onRaise: () => void
  onLower: () => void
  onLeaveStage: () => void
  variant: 'floating' | 'phone'
}) {
  if (myStage === 'ON_STAGE')
    return (
      <ControlButton
        variant={variant}
        label="Leave stage"
        icon={<ArrowDownToLine />}
        disabled={busy}
        onClick={onLeaveStage}
      />
    )
  const raised = myStage === 'REQUESTED_TO_JOIN_STAGE' || myStage === 'ACCEPTED_TO_JOIN_STAGE'
  return (
    <ControlButton
      variant={variant}
      label={raised ? 'Lower hand' : 'Raise hand'}
      icon={<Hand />}
      tone={raised ? 'active' : 'neutral'}
      pressed={raised}
      disabled={busy}
      onClick={raised ? onLower : onRaise}
    />
  )
}
