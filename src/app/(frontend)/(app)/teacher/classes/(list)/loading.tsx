import React from 'react'

import { PageSkeleton, SkeletonRows, SkeletonTabs, SkeletonToolbar } from '@/components/ui/Skeleton'

/** Classes list while it loads: tabs, search and rows. */
export default function Loading() {
  return (
    <PageSkeleton label="Loading classes…" header={{ title: 120, subtitle: '42%', actions: [104] }}>
      <SkeletonTabs widths={[68, 36, 48, 40]} />
      <SkeletonToolbar />
      <SkeletonRows count={6} side={84} rowClassName="class-row" />
    </PageSkeleton>
  )
}
