'use client'

import React, { memo, useEffect, useRef } from 'react'

import { isAutoplayBlock, releaseAudioElement, setSink, takeAudioElement } from './media'
import { type RemoteAudio, useMeetingObject, useRemoteAudio, useSpeakerId } from './useMeeting'

/**
 * Plays the class sound: one <audio> element per remote track (mic or screen audio of everyone
 * on stage), on the speaker picked in the Devices panel. The SDK consumes the audio but does
 * not play it (see media.ts). `onBlocked` fires when the browser refuses to start sound before
 * a click.
 */
export const RoomAudio = memo(function RoomAudio({ onBlocked }: { onBlocked: () => void }) {
  const meeting = useMeetingObject()
  const tracks = useRemoteAudio(meeting)
  const speaker = useSpeakerId(meeting)
  const hostRef = useRef<HTMLDivElement>(null)
  return (
    <div ref={hostRef} className="room-audio" hidden aria-hidden>
      {tracks.map((t) => (
        <TrackAudio
          key={t.key}
          item={t}
          hostRef={hostRef}
          speaker={speaker}
          onBlocked={onBlocked}
        />
      ))}
    </div>
  )
})

function TrackAudio({
  item,
  hostRef,
  speaker,
  onBlocked,
}: {
  item: RemoteAudio
  hostRef: React.RefObject<HTMLDivElement | null>
  speaker: string | null
  onBlocked: () => void
}): null {
  const elRef = useRef<HTMLAudioElement | null>(null)
  const speakerRef = useRef(speaker)
  const { track } = item

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    const el = takeAudioElement()
    elRef.current = el
    el.dataset.key = item.key
    host.appendChild(el)
    el.srcObject = new MediaStream([track])
    const start = async () => {
      await setSink(el, speakerRef.current)
      try {
        await el.play()
      } catch (err) {
        if (isAutoplayBlock(err)) onBlocked()
      }
    }
    void start()
    return () => {
      elRef.current = null
      releaseAudioElement(el)
    }
    // item.key is stable for a given track (the list is keyed by it)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [track, hostRef, onBlocked])

  useEffect(() => {
    speakerRef.current = speaker
    if (elRef.current) void setSink(elRef.current, speaker)
  }, [speaker])

  return null
}

/**
 * Inside a click: start every class audio element in this room. Resolves true when all of them
 * play (sound is on), false when the browser still blocks one.
 */
export async function playRoomAudio(root: HTMLElement | null): Promise<boolean> {
  if (!root) return true
  const els = Array.from(root.querySelectorAll<HTMLAudioElement>('audio[data-room-audio]'))
  const results = await Promise.all(
    els.map((el) =>
      el.srcObject
        ? el.play().then(
            () => true,
            (err: unknown) => !isAutoplayBlock(err),
          )
        : true,
    ),
  )
  return results.every(Boolean)
}
