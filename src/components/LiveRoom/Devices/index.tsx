'use client'

import React, { useCallback, useEffect, useState } from 'react'

import { panelStyles } from '../panelStyles'
import { type Meeting, useMeetingEvent } from '../useMeeting'

type Device = { deviceId: string; label: string; kind: string }

/** Pick microphone, camera (teachers) and speaker; teachers also get the stage image. */
export function DevicesPanel({
  meeting,
  canMic,
  canCam,
  children,
}: {
  meeting: Meeting
  canMic: boolean
  canCam: boolean
  /** More settings below the devices */
  children?: React.ReactNode
}) {
  const [lists, setLists] = useState<{ audio: Device[]; video: Device[]; speaker: Device[] }>({
    audio: [],
    video: [],
    speaker: [],
  })
  const [current, setCurrent] = useState<{ audio?: string; video?: string; speaker?: string }>({})
  const [error, setError] = useState<string | null>(null)

  // Read the lists now and again whenever a device is plugged in or removed
  const [version, setVersion] = useState(0)
  useMeetingEvent(
    meeting.self,
    'deviceListUpdate',
    useCallback(() => setVersion((v) => v + 1), []),
  )

  useEffect(() => {
    let alive = true
    const self = meeting.self
    Promise.all([
      self.getAudioDevices().catch((): never[] => []),
      self.getVideoDevices().catch((): never[] => []),
      self.getSpeakerDevices().catch((): never[] => []),
    ]).then(([audio, video, speaker]) => {
      if (!alive) return
      setLists({ audio, video, speaker } as unknown as typeof lists)
      try {
        const cur = self.getCurrentDevices()
        setCurrent({
          audio: cur.audio?.deviceId,
          video: cur.video?.deviceId,
          speaker: cur.speaker?.deviceId,
        })
      } catch {
        /* no devices yet */
      }
    })
    return () => {
      alive = false
    }
  }, [meeting, version])

  const pick = async (kind: 'audio' | 'video' | 'speaker', id: string) => {
    const device = lists[kind].find((d) => d.deviceId === id)
    if (!device) return
    setError(null)
    try {
      await meeting.self.setDevice(device as unknown as MediaDeviceInfo)
      setCurrent((c) => ({ ...c, [kind]: id }))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not switch device.')
    }
  }

  const select = (kind: 'audio' | 'video' | 'speaker', label: string) => (
    <label className="grid gap-1.5 text-sm font-medium">
      <span>{label}</span>
      <select
        className={`${panelStyles.select} h-10 w-full`}
        value={current[kind] ?? ''}
        onChange={(e) => pick(kind, e.target.value)}
        disabled={!lists[kind].length}
      >
        {!lists[kind].length ? <option value="">None found</option> : null}
        {lists[kind].map((d, i) => (
          <option key={d.deviceId || i} value={d.deviceId}>
            {d.label || `${label} ${i + 1}`}
          </option>
        ))}
      </select>
    </label>
  )

  return (
    <div className={`${panelStyles.scroll} grid content-start gap-4`}>
      {canMic ? select('audio', 'Microphone') : null}
      {canCam ? select('video', 'Camera') : null}
      {select('speaker', 'Speaker')}
      {!canMic ? (
        <p className={panelStyles.note}>
          Your mic stays off while you watch. Raise your hand to ask to speak.
        </p>
      ) : null}
      {error ? <p className={panelStyles.error}>{error}</p> : null}
      {children}
    </div>
  )
}
