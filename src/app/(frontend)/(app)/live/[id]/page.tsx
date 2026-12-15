import type { Metadata } from 'next'
import Link from 'next/link'
import React from 'react'

import { IconLive } from '@/components/ui/icons'
import { homePathFor, requireUser } from '@/lib/session'

export const metadata: Metadata = { title: 'Live class' }
export const dynamic = 'force-dynamic'

// Placeholder: the live class room (custom RealtimeKit UI) is built in task 7 at this route.
export default async function LiveClassPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const user = await requireUser(`/live/${id}`)
  const back =
    user.role === 'student'
      ? `/student/classes/${encodeURIComponent(id)}`
      : `/teacher/classes/${encodeURIComponent(id)}`
  return (
    <section className="panel empty" style={{ maxWidth: 640, marginInline: 'auto' }}>
      <IconLive />
      <h1 style={{ fontSize: 'var(--text-heading)' }}>The live room is on its way</h1>
      <p>The class room with video, whiteboard and chat is being built. Please check back soon.</p>
      <Link className="btn btn-dark" href={user.role === 'admin' ? homePathFor(user) : back}>
        Go back
      </Link>
    </section>
  )
}
