'use client'

import React from 'react'

import { cn } from '@/lib/utils'

import { useIsSpeaking, useMeetingObject } from '../useMeeting'

/** The speaking ring: the only part of a tile that re-renders on activeSpeaker. */
export function SpeakingRing({ peerId, audio }: { peerId: string; audio: boolean }) {
  const speaking = useIsSpeaking(useMeetingObject(), peerId)
  return (
    <span
      aria-hidden
      className={cn(
        'pointer-events-none absolute inset-0 rounded-[inherit] transition-shadow duration-150',
        speaking && audio && 'shadow-[inset_0_0_0_3px_var(--color-marigold)]',
      )}
    />
  )
}
