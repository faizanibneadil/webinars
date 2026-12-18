import React from 'react'

import {
  PageSkeleton,
  SkeletonPanel,
  SkeletonStatGrid,
  SkeletonTable,
} from '@/components/ui/Skeleton'

/** My attendance while it loads: summary tiles and the classes table. */
export default function Loading() {
  return (
    <PageSkeleton label="Loading your attendance…" header={{ title: 190 }}>
      <div className="attendance">
        <SkeletonStatGrid />
        <SkeletonPanel title={80} flush>
          <SkeletonTable rows={5} columns={4} tableClassName="att-table" />
        </SkeletonPanel>
      </div>
    </PageSkeleton>
  )
}
