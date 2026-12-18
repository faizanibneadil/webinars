import React from 'react'

import { PageSkeleton, SkeletonTable, SkeletonTabs } from '@/components/ui/Skeleton'

/** Teacher requests while they load: tabs and the requests table. */
export default function Loading() {
  return (
    <PageSkeleton label="Loading teacher requests…" header={{ title: 210, subtitle: '56%' }}>
      <SkeletonTabs widths={[76, 84, 76]} />
      <SkeletonTable
        rows={5}
        columns={4}
        avatar
        action={150}
        className="panel admin-table-wrap"
        tableClassName="admin-table"
      />
    </PageSkeleton>
  )
}
