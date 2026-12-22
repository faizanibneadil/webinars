import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import React from 'react'

import { Recorder } from '@/components/Recorder'
import { getRequest } from '@/lib/request'
import { loadRecorderClass } from '@/services/liveClass/loadRecorderClass'

export const metadata: Metadata = { title: 'Class recorder', robots: { index: false } }
export const dynamic = 'force-dynamic'

/** Opened by RealtimeKit's cloud recorder, never by people: what this page shows is the video. */
export default async function RecordPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; key: string }>
  searchParams: Promise<{ mock?: string }>
}) {
  const { id, key } = await params
  const { mock } = await searchParams
  const room = await loadRecorderClass(await getRequest(null), id, key)
  if (!room) notFound()
  // Development only, like the live room: ?mock=1 films a simulated class
  const useMock = process.env.NODE_ENV !== 'production' && mock === '1'
  return <Recorder room={room} mock={useMock} />
}
