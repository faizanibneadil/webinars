import React from 'react'

import { PageSkeleton, Skeleton, SkeletonTable, SkeletonTabs } from '@/components/ui/Skeleton'

/** People while it loads: role tabs with search, and the people table. */
export default function Loading() {
  return (
    <PageSkeleton label="Loading people…" header={{ title: 100, subtitle: '34%' }}>
      <div className="people-bar">
        <SkeletonTabs widths={[56, 64, 64, 56]} />
        <div className="people-search">
          <span className="search">
            <Skeleton className="skel-input" />
          </span>
        </div>
      </div>
      <SkeletonTable
        rows={8}
        columns={5}
        avatar
        action={112}
        className="panel admin-table-wrap"
        tableClassName="admin-table"
      />
    </PageSkeleton>
  )
}
