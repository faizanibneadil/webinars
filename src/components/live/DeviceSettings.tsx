'use client'

import React, { useEffect, useState } from 'react'

import type { Meeting } from './useMeeting'

type Device = { deviceId: string; label: string; kind: string }

export function DevicesPanel({ meeting, canProduce }: { meeting: Meeting; canProduce: boolean }) {
  const [lists, setLists] = useState<{ audio: Device[]; video: Device[]; speaker: Device[] }>({
    audio: [],
    video: [],
    speaker: [],
  })
  const [current, setCurrent] = useState<{ audio?: string; video?: string; speaker?: string }>({})
  const [error, setError] = useState<string | null>(null)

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
  }, [meeting])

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
    <label className="device-field">
      <span>{label}</span>
      <select
        className="room-select"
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
    <div className="devices">
      {canProduce ? select('audio', 'Microphone') : null}
      {canProduce ? select('video', 'Camera') : null}
      {select('speaker', 'Speaker')}
      {!canProduce ? (
        <p className="people-note">
          Your mic and camera stay off while you watch. Raise your hand to ask to speak.
        </p>
      ) : null}
      {error ? <p className="chat-error">{error}</p> : null}
    </div>
  )
}
