import type { Metadata } from 'next'
import React from 'react'
import { EmptyState } from '@/components/ui/EmptyState'
import { IconRecording } from '@/components/ui/icons'
import { PageHeader } from '@/components/ui/PageHeader'
import { findRecordings } from '@/utilities/findRecordings'
import { getPayloadClient } from '@/utilities/getPayloadClient'
import { requireStudent } from '@/utilities/requireStudent'
import { RecordingCard } from '@/collections/Media/components/RecordingCard'

export const metadata: Metadata = { title: 'Recordings' }
export const dynamic = 'force-dynamic'

export default async function RecordingsPage() {
  const user = await requireStudent('/student/recordings')
  const payload = await getPayloadClient()
  const recordings = await findRecordings(payload, user)

  return (
    <>
      <PageHeader
        title="Recordings"
        subtitle="Class recordings your teachers shared. Only you and your class can watch them."
      />
      {recordings.length ? (
        <ul className="bcards">
          {recordings.map((m) => (
            <RecordingCard key={m.id} media={m} />
          ))}
        </ul>
      ) : (
        <EmptyState icon={<IconRecording />} title="No recordings yet">
          After a class, your teacher can share its recording. It will show up here.
        </EmptyState>
      )}
    </>
  )
}
