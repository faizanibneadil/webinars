import React from 'react'

import { PageSkeleton, SkeletonCards } from '@/components/ui/Skeleton'

/** Recordings while it loads: a grid of 16:9 recording cards. */
export default function Loading() {
  return (
    <PageSkeleton label="Loading recordings…" header={{ title: 150, subtitle: '58%' }}>
      <SkeletonCards count={6} media />
    </PageSkeleton>
  )
}
