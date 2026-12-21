'use client'

import { Disc } from 'lucide-react'
import React from 'react'

import { useMeetingObject, useRecording } from '../useMeeting'
import { ControlButton } from './ControlButton'

/** Teachers: start or stop the class recording. Subscribes to the recording state itself. */
export function RecordButton({
  busy,
  onToggle,
  variant,
}: {
  busy: boolean
  onToggle: () => void
  variant: 'floating' | 'phone'
}) {
  const recState = useRecording(useMeetingObject())
  const recording = recState === 'RECORDING' || recState === 'STOPPING'
  return (
    <ControlButton
      variant={variant}
      label={recording || recState === 'STARTING' ? 'Stop recording' : 'Record'}
      icon={<Disc />}
      tone={recording ? 'active' : 'neutral'}
      pressed={recording}
      disabled={busy || recState === 'STOPPING'}
      onClick={onToggle}
    />
  )
}
