import Link from 'next/link'
import React from 'react'

import { SkeletonLine } from '@/components/ui/Skeleton'
import { BrandMark } from '@/components/ui/icons'
import { site } from '@/lib/site'

/**
 * Live room while the server checks access: the same dark room screen as the lobby and the
 * "Connecting" state, so there is no white flash before the room.
 */
export default function Loading() {
  return (
    <main className="room-screen room-loading" aria-busy="true">
      <Link href="/dashboard" className="room-screen-brand" aria-label={`${site.name} home`}>
        <BrandMark /> <span>{site.name}</span>
      </Link>
      <div className="room-screen-body" role="status">
        <p className="room-screen-class" aria-hidden="true">
          <SkeletonLine width={180} dark />
        </p>
        <h1>Opening the class…</h1>
        <p>Checking your seat. This takes a moment.</p>
        <div className="room-spinner" aria-hidden />
      </div>
    </main>
  )
}
