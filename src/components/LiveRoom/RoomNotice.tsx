import Link from 'next/link'
import React from 'react'

import { RoomScreen } from './RoomScreen'
import { screenStyles } from './RoomScreen/screenStyles'

type Kind = 'denied' | 'cancelled' | 'not-configured' | 'removed'

const copy: Record<Kind, (presenter: boolean) => { heading: string; body: string }> = {
  denied: () => ({
    heading: 'This room is closed to you',
    body: 'Ask your teacher to add you to the class, or request access from the class page.',
  }),
  removed: () => ({
    heading: 'You were removed from this class',
    body: 'Your teacher removed you from the live room. Talk to your teacher if you think this was a mistake.',
  }),
  cancelled: () => ({
    heading: 'This class was cancelled',
    body: 'Your teacher cancelled this class. Check your classes for the next one.',
  }),
  'not-configured': (presenter) => ({
    heading: 'Live classes are not set up yet',
    body: presenter
      ? 'The video service (Cloudflare RealtimeKit) has no app id or API token yet. Ask the admin to add them, then open this room again.'
      : 'The video service is not ready yet. Please tell your teacher and try again later.',
  }),
}

/** Full-screen message for rooms a user cannot enter (rendered on the server). */
export function RoomNotice({
  kind,
  title,
  backHref,
  presenter = false,
}: {
  kind: Kind
  title: string
  backHref: string
  presenter?: boolean
}) {
  const { heading, body } = copy[kind](presenter)
  return (
    <RoomScreen classTitle={title}>
      <h1 className={screenStyles.heading}>{heading}</h1>
      <p className={screenStyles.text}>{body}</p>
      <Link className={screenStyles.primary} href={backHref}>
        Go back
      </Link>
    </RoomScreen>
  )
}
