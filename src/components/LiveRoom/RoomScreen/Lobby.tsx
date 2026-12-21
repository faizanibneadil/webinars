'use client'

import { Mic, MicOff, Video, VideoOff } from 'lucide-react'
import React from 'react'

import { LocalTime } from '@/components/LocalTime'
import { cn } from '@/lib/utils'

import type { Devices } from '../joinFlow'
import type { RoomClass } from '../types'
import { screenStyles } from './screenStyles'

/** Heading, text and button label for the lobby, by role and class status. */
function lobbyCopy(presenter: boolean, status: RoomClass['status'], startTime: string | null) {
  if (presenter) {
    if (status === 'draft')
      return {
        heading: 'This class is still a draft',
        body: 'Schedule it from the class page first, then start it here.',
        action: 'Join class',
      }
    if (status === 'live')
      return {
        heading: 'Your class is live',
        body: 'Pick what to turn on, then enter the room.',
        action: 'Enter class',
      }
    if (status === 'ended')
      return {
        heading: 'This class has ended',
        body: 'You can open it again if you need more time. Students can join while it is live.',
        action: 'Open class again',
      }
    return {
      heading: 'Start your class',
      body: 'Students can join as soon as you start. Pick what to turn on first.',
      action: 'Start class',
    }
  }
  return {
    heading: 'Ready to join?',
    body:
      status !== 'live' && startTime
        ? 'The class opens when your teacher starts it, and your teacher lets you in. You can wait here.'
        : 'You join with your microphone and camera off. Your teacher lets you in, then you can raise your hand to ask to speak.',
    action: 'Join class',
  }
}

function DeviceToggle({
  on,
  onClick,
  icon,
  label,
}: {
  on: boolean
  onClick: () => void
  icon: React.ReactNode
  label: string
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        'inline-flex h-11 items-center gap-2 rounded-full px-4 font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-marigold [&_svg]:size-5',
        on ? 'bg-chalk text-board' : 'text-chalk-muted hover:text-chalk',
      )}
    >
      {icon}
      <span>{label}</span>
    </button>
  )
}

/** Before joining: what happens next, and for teachers whether mic and camera start on. */
export function Lobby({
  presenter,
  status,
  startTime,
  devices,
  setDevices,
  onJoin,
  mock,
}: {
  presenter: boolean
  status: RoomClass['status']
  startTime: string | null
  devices: Devices
  setDevices: (d: Devices) => void
  onJoin: () => void
  mock: boolean
}) {
  const { heading, body, action } = lobbyCopy(presenter, status, startTime)
  const live = status === 'live'
  return (
    <>
      <h1 className={screenStyles.heading}>{heading}</h1>
      <p className={screenStyles.text}>
        {body}
        {!presenter && !live && startTime ? (
          <>
            {' '}
            Starts <LocalTime iso={startTime} />.
          </>
        ) : null}
      </p>
      {presenter && status !== 'draft' ? (
        <div
          role="group"
          aria-label="Join with"
          className="mt-2 inline-flex gap-1 rounded-full border border-board-line p-1"
        >
          <DeviceToggle
            on={devices.audio}
            onClick={() => setDevices({ ...devices, audio: !devices.audio })}
            icon={devices.audio ? <Mic /> : <MicOff />}
            label={devices.audio ? 'Mic on' : 'Mic off'}
          />
          <DeviceToggle
            on={devices.video}
            onClick={() => setDevices({ ...devices, video: !devices.video })}
            icon={devices.video ? <Video /> : <VideoOff />}
            label={devices.video ? 'Camera on' : 'Camera off'}
          />
        </div>
      ) : null}
      {presenter && status === 'draft' && !mock ? null : (
        <button
          type="button"
          className={cn(screenStyles.primary, 'mt-2 min-w-56')}
          onClick={onJoin}
        >
          {action}
        </button>
      )}
      {mock ? (
        <p className={cn(screenStyles.text, 'text-sm')}>Simulated meeting (development only).</p>
      ) : null}
    </>
  )
}
