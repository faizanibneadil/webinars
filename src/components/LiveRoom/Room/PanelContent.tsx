'use client'

import React from 'react'

import { ChatPanel } from '../Chat'
import { DevicesPanel } from '../Devices'
import { PeoplePanel } from '../People'
import { HandsPanel } from '../People/HandsPanel'
import { WaitingList } from '../People/WaitingList'
import type { Admission } from '../useAdmission'
import type { Meeting } from '../useMeeting'
import type { StageAllowance } from '../types'
import type { PanelId } from './panels'
import type { useRoomActions } from './useRoomActions'

/** The body of the open panel (laptop) or tab (phone). */
export function PanelContent({
  id,
  meeting,
  presenter,
  selfUserId,
  canProduce,
  allowances,
  admission,
  actions,
}: {
  id: PanelId
  meeting: Meeting
  presenter: boolean
  selfUserId: string
  /** May send mic or camera (shows those device pickers) */
  canProduce: boolean
  allowances: Record<string, StageAllowance>
  admission: Admission
  actions: ReturnType<typeof useRoomActions>
}) {
  if (id === 'chat') return <ChatPanel selfUserId={selfUserId} />
  if (id === 'devices') return <DevicesPanel meeting={meeting} canProduce={canProduce} />
  if (id === 'hands')
    return <HandsPanel busy={actions.busy} onAllow={actions.allow} onDecline={actions.decline} />
  return (
    <PeoplePanel
      presenter={presenter}
      waiting={presenter ? <WaitingList admission={admission} /> : null}
      allowances={allowances}
      busy={actions.busy}
      onAllow={actions.allow}
      onDecline={actions.decline}
      onRemoveFromStage={actions.removeFromStage}
      onMute={actions.muteMic}
      onStopCam={actions.stopCam}
      onRemoveFromClass={presenter ? actions.removeFromClass : undefined}
    />
  )
}
