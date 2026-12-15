import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import type { PayloadRequest } from 'payload'
import React from 'react'

import { canAccessWebinar, canManageWebinar } from '@/access/webinars'
import { LiveRoom } from '@/components/live/LiveRoom'
import { RoomNotice } from '@/components/live/RoomNotice'
import type { RoomClass } from '@/components/live/types'
import { requireUser } from '@/lib/session'
import { getPayloadClient } from '@/lib/teacher'
import type { User, Webinar } from '@/payload-types'
import { isRealtimeConfigured } from '@/realtime/client'

export const metadata: Metadata = { title: 'Live class' }
export const dynamic = 'force-dynamic'

const backPathFor = (user: User, id: number, presenter: boolean) => {
  if (user.role === 'admin' && !presenter) return '/admin'
  if (presenter)
    return user.role === 'admin' ? `/admin/collections/webinars/${id}` : `/teacher/classes/${id}`
  return `/student/classes/${id}`
}

/**
 * The live class room. The server decides who may enter (same rules as the join API):
 * host, co-hosts, course staff and admins enter as presenters; students with access to the
 * class enter as viewers. Everyone else sees "no access" and never gets the room UI.
 */
export default async function LiveClassPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ mock?: string }>
}) {
  const { id } = await params
  const { mock } = await searchParams
  const user = await requireUser(`/live/${id}`)
  const num = Number(id)
  if (!Number.isInteger(num) || num <= 0) notFound()

  const payload = await getPayloadClient()
  const webinar = (await payload
    .findByID({ collection: 'webinars', id: num, depth: 0, overrideAccess: true })
    .catch((): null => null)) as Webinar | null
  if (!webinar) notFound()

  const req = { payload, user, context: {} } as unknown as PayloadRequest
  const presenter = await canManageWebinar(req, num, user)
  const allowed = presenter || (await canAccessWebinar(req, num, user))
  // Students who cannot see the class (drafts, no access) get the same answer as a
  // missing class, so the page does not reveal that it exists.
  if (!allowed) {
    return (
      <RoomNotice
        kind="denied"
        title=""
        backHref={user.role === 'student' ? '/student/browse' : '/dashboard'}
      />
    )
  }

  const backHref = backPathFor(user, num, presenter)
  if (webinar.status === 'cancelled') {
    return <RoomNotice kind="cancelled" title={webinar.title} backHref={backHref} />
  }
  if (webinar.status === 'draft' && !presenter) {
    return <RoomNotice kind="denied" title="" backHref={backHref} />
  }

  const room: RoomClass = {
    id: webinar.id,
    title: webinar.title,
    status: webinar.status,
    startTime: webinar.startTime ?? null,
    duration: webinar.duration ?? 60,
    chat: webinar.features?.chat !== false,
    whiteboard: webinar.features?.whiteboard !== false,
  }

  // Development only: ?mock=1 runs the room against a simulated meeting, so the UI can be
  // tried without RealtimeKit credentials. Production builds ignore it.
  const useMock = process.env.NODE_ENV !== 'production' && mock === '1'

  if (!useMock && !isRealtimeConfigured()) {
    return (
      <RoomNotice
        kind="not-configured"
        title={webinar.title}
        backHref={backHref}
        presenter={presenter}
      />
    )
  }

  return (
    <LiveRoom
      room={room}
      role={presenter ? 'presenter' : 'viewer'}
      me={{ id: user.id, name: user.name || user.username || 'You' }}
      backHref={backHref}
      mock={useMock}
    />
  )
}
