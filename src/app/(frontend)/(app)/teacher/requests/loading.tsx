import React from 'react'

import { PageSkeleton, SkeletonRows, SkeletonTabs } from '@/components/ui/Skeleton'

/** Enrollment requests while they load: tabs and request rows with actions. */
export default function Loading() {
  return (
    <PageSkeleton label="Loading requests…" header={{ title: 260, subtitle: '52%' }}>
      <SkeletonTabs widths={[60, 64, 64]} />
      <SkeletonRows count={4} lead="none" side={152} />
    </PageSkeleton>
  )
}
