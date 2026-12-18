import React from 'react'

import { PageSkeleton, SkeletonRows } from '@/components/ui/Skeleton'

/** Courses list while it loads. */
export default function Loading() {
  return (
    <PageSkeleton label="Loading courses…" header={{ title: 130, subtitle: '44%', actions: [112] }}>
      <SkeletonRows count={5} lead="thumb" />
    </PageSkeleton>
  )
}
