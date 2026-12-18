import React from 'react'

import {
  PageSkeleton,
  SkeletonCards,
  SkeletonTabs,
  SkeletonToolbar,
} from '@/components/ui/Skeleton'

/** Browse while it loads: tabs, search and filter, card grid. */
export default function Loading() {
  return (
    <PageSkeleton label="Loading classes…" header={{ title: 110 }}>
      <SkeletonTabs widths={[60, 60]} />
      <SkeletonToolbar select className="toolbar browse-toolbar" />
      <SkeletonCards count={6} />
    </PageSkeleton>
  )
}
