'use client'

import Link from 'next/link'
import React from 'react'

import type { EndReason } from '../phases'
import { screenStyles } from './screenStyles'

const copy = (
  presenter: boolean,
): Record<EndReason, { h: string; p: string; rejoin: boolean }> => ({
  ended: {
    h: 'This class has ended',
    p: presenter
      ? 'Everyone has left the room. Recordings show on the class page once they are copied.'
      : 'Thanks for joining. If the teacher shares the recording, you will find it under Recordings.',
    rejoin: false,
  },
  removed: {
    h: 'You were removed from the class',
    p: 'The teacher took you out of the live room. If this was a mistake, try joining again.',
    rejoin: true,
  },
  left: {
    h: 'You left the class',
    p: 'The class is still running. You can join again.',
    rejoin: true,
  },
  disconnected: {
    h: 'Connection lost',
    p: 'We could not reconnect you. Check your internet, then join again.',
    rejoin: true,
  },
})

/** After the room: ended, left, removed or the connection could not come back. */
export function OutScreen({
  reason,
  presenter,
  backHref,
  onRejoin,
}: {
  reason: EndReason
  presenter: boolean
  backHref: string
  onRejoin: () => void
}) {
  const t = copy(presenter)[reason]
  return (
    <>
      <h1 className={screenStyles.heading}>{t.h}</h1>
      <p className={screenStyles.text}>{t.p}</p>
      <div className={screenStyles.actions}>
        {t.rejoin ? (
          <button type="button" className={screenStyles.primary} onClick={onRejoin}>
            Join again
          </button>
        ) : null}
        <Link className={t.rejoin ? screenStyles.link : screenStyles.primary} href={backHref}>
          Go back
        </Link>
      </div>
    </>
  )
}
