'use client'

import Link from 'next/link'
import React from 'react'

import { LocalTime } from '@/components/LocalTime'

import { type Phase, REJOIN_DELAYS_MS } from '../phases'
import { Countdown } from './Countdown'
import { screenStyles } from './screenStyles'
import { Spinner } from './Spinner'

type MessagePhase = Extract<
  Phase,
  { kind: 'connecting' | 'rejoining' | 'waiting' | 'admission' | 'denied' | 'blocked' | 'error' }
>

/** The message for every in-between phase: joining, reconnecting, waiting, turned away. */
export function PhaseMessage({
  phase,
  startTime,
  backHref,
  onRetry,
}: {
  phase: MessagePhase
  startTime: string | null
  backHref: string
  onRetry: () => void
}) {
  const back = (label = 'Go back') => (
    <Link className={screenStyles.link} href={backHref}>
      {label}
    </Link>
  )
  const retry = (label: string) => (
    <button type="button" className={screenStyles.primary} onClick={onRetry}>
      {label}
    </button>
  )
  const view = (() => {
    switch (phase.kind) {
      case 'connecting':
        return {
          heading: `${phase.label}…`,
          body: 'Connecting to the class. This takes a few seconds.',
          spinner: true,
        }
      case 'rejoining':
        return {
          heading: 'Reconnecting…',
          body: (
            <>
              Your connection dropped. Joining again <Countdown at={phase.at} /> (try{' '}
              {phase.attempt} of {REJOIN_DELAYS_MS.length}).
            </>
          ),
          spinner: true,
          actions: back(),
        }
      case 'waiting':
        return {
          heading: 'Your teacher has not started yet',
          body: (
            <>
              {startTime ? (
                <>
                  The class is set for <LocalTime iso={startTime} />.{' '}
                </>
              ) : null}
              Keep this page open. You will join as soon as the class goes live.
            </>
          ),
          spinner: true,
        }
      case 'admission':
        return {
          heading: 'Waiting for the teacher to let you in',
          body: 'Your teacher can see that you are here. Keep this page open: the class opens as soon as they let you in.',
          spinner: true,
          actions: back('Leave'),
        }
      case 'denied':
        return {
          heading: 'Your teacher did not let you in',
          body: 'You are not in the class. If you think this was a mistake, talk to your teacher, then ask to join again.',
          actions: (
            <>
              {retry('Ask to join again')}
              {back()}
            </>
          ),
        }
      case 'blocked':
        return {
          heading: phase.heading,
          body: phase.body,
          actions: (
            <Link className={screenStyles.primary} href={backHref}>
              Go back
            </Link>
          ),
        }
      case 'error':
        return {
          heading: 'Could not join the class',
          body: phase.message,
          actions: (
            <>
              {retry('Try again')}
              {back()}
            </>
          ),
        }
    }
  })()
  return (
    <>
      <h1 className={screenStyles.heading}>{view.heading}</h1>
      <p className={screenStyles.text}>{view.body}</p>
      {'spinner' in view && view.spinner ? <Spinner /> : null}
      {'actions' in view && view.actions ? (
        <div className={screenStyles.actions}>{view.actions}</div>
      ) : null}
    </>
  )
}
