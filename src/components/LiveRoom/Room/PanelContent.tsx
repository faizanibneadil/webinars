'use client'

import React from 'react'

import { ChatPanel } from '../Chat'
import { DevicesPanel } from '../Devices'
import { StageImagePicker, type StageImagePickerProps } from '../Devices/StageImagePicker'
import { NotesPanel } from '../Notes'
import type { NoteStore } from '../Notes/noteStore'
import { PeoplePanel } from '../People'
import { HandsPanel } from '../People/HandsPanel'
import { WaitingList } from '../People/WaitingList'
import type { Admission } from '../useAdmission'
import type { Meeting } from '../useMeeting'
import type { PanelId } from './panels'
import type { useRoomActions } from './useRoomActions'

/** The body of the open panel (laptop) or tab (phone). */
export function PanelContent({
  id,
  meeting,
  presenter,
  selfUserId,
  canMic,
  canCam,
  admission,
  actions,
  stageImage,
  notes,
}: {
  id: PanelId
  meeting: Meeting
  presenter: boolean
  selfUserId: string
  /** May send mic / camera (shows those device pickers) */
  canMic: boolean
  canCam: boolean
  admission: Admission
  actions: ReturnType<typeof useRoomActions>
  /** Teachers: the image an empty stage shows */
  stageImage: StageImagePickerProps | null
  notes: NoteStore
}) {
  if (id === 'chat') return <ChatPanel selfUserId={selfUserId} />
  if (id === 'notes') return <NotesPanel store={notes} />
  if (id === 'devices') {
    return (
      <DevicesPanel meeting={meeting} canMic={canMic} canCam={canCam}>
        {stageImage ? <StageImagePicker {...stageImage} /> : null}
      </DevicesPanel>
    )
  }
  if (id === 'hands')
    return <HandsPanel busy={actions.busy} onAllow={actions.allow} onDecline={actions.decline} />
  return (
    <PeoplePanel
      presenter={presenter}
      waiting={presenter ? <WaitingList admission={admission} /> : null}
      busy={actions.busy}
      onAllow={actions.allow}
      onDecline={actions.decline}
      onRemoveFromStage={actions.removeFromStage}
      onMute={actions.muteMic}
      onRemoveFromClass={presenter ? actions.removeFromClass : undefined}
    />
  )
}
