import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import React from 'react'

import { checkIsAdmin } from '@/access/utilities'
import { getAccessScope } from '@/utilities/getAccessScope'
import { webinarRights } from '@/utilities/webinarRights'
import { LiveRoom } from '@/components/LiveRoom'
import { RoomNotice } from '@/components/LiveRoom/RoomNotice'
import type { RoomClass } from '@/components/LiveRoom/types'
import { getRequest } from '@/lib/request'
import type { User, Webinar } from '@/payload-types'
import { isRemoved } from '@/utilities/isRemoved'
import { requireUser } from '@/utilities/requireUser'
import { isRealtimeConfigured } from '@/lib/realtimekit/api/rtk'
import { stageImageUrl } from '@/services/liveClass/stageImageUrl'
import { relId } from '@/utilities/relId'

export const metadata: Metadata = { title: 'Live class' }
export const dynamic = 'force-dynamic'

const backPathFor = (user: User, id: number, presenter: boolean) => {
  if (user.role === 'admin' && !presenter) return '/manage'
  if (presenter) return `/teacher/classes/${id}`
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

  const req = await getRequest(user)
  // The access scope loads alongside the class; the rights are then worked out from the doc
  const loadWebinar: Promise<Webinar | null> = req.payload
    .findByID({ collection: 'webinars', id: num, depth: 0, overrideAccess: true, req })
    .catch((): null => null)
  // Admins need no scope; for everyone else it is cached on req for webinarRights below
  const loadScope = checkIsAdmin(user) ? null : getAccessScope(req, user).catch((): null => null)
  const [webinar] = await Promise.all([loadWebinar, loadScope])
  if (!webinar) notFound()

  const rights = await webinarRights(req, webinar, user)
  const presenter = rights.manage
  const allowed = rights.access
  // Users who cannot see the class (no access, or a draft for a student) get the same answer
  // as a missing class, so the page does not reveal that it exists.
  if (!allowed) notFound()
  if (webinar.status === 'draft' && !presenter) notFound()

  const backHref = backPathFor(user, num, presenter)
  if (webinar.status === 'cancelled') {
    return <RoomNotice kind="cancelled" title={webinar.title} backHref={backHref} />
  }
  if (!presenter && isRemoved(webinar, user.id)) {
    return <RoomNotice kind="removed" title={webinar.title} backHref={backHref} />
  }

  const room: RoomClass = {
    id: webinar.id,
    title: webinar.title,
    status: webinar.status,
    startTime: webinar.startTime ?? null,
    duration: webinar.duration ?? 60,
    chat: webinar.features?.chat !== false,
    whiteboard: webinar.features?.whiteboard !== false,
    hostId: relId(webinar.host),
    stageImage: await stageImageUrl(req, webinar),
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
