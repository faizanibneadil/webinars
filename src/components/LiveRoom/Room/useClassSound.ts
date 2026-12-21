'use client'

import { type RefObject, useCallback, useEffect, useState } from 'react'

import { playRoomAudio } from '../RoomAudio'

/**
 * Browsers may block the class sound until the page is touched. While it is blocked a banner
 * shows, and any click or key press in the page turns the sound on.
 */
export function useClassSound(roomRef: RefObject<HTMLElement | null>) {
  const [needsSound, setNeedsSound] = useState(false)
  const soundBlocked = useCallback(() => setNeedsSound(true), [])
  // Runs inside a click: starts every class audio element, keeps the banner if still blocked
  const enableSound = useCallback(() => {
    void playRoomAudio(roomRef.current).then((ok) => setNeedsSound(!ok))
  }, [roomRef])
  useEffect(() => {
    if (!needsSound) return
    const opts = { capture: true }
    document.addEventListener('pointerdown', enableSound, opts)
    // iOS Safari only treats click/touchend as a gesture that may start playback
    document.addEventListener('click', enableSound, opts)
    document.addEventListener('keydown', enableSound, opts)
    return () => {
      document.removeEventListener('pointerdown', enableSound, opts)
      document.removeEventListener('click', enableSound, opts)
      document.removeEventListener('keydown', enableSound, opts)
    }
  }, [enableSound, needsSound])
  return { needsSound, setNeedsSound, soundBlocked, enableSound }
}
