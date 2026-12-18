import React from 'react'

import { AuthShell } from '@/components/auth/AuthShell'
import {
  LoadingRegion,
  SkeletonButton,
  SkeletonField,
  SkeletonLine,
} from '@/components/ui/Skeleton'

/** Teacher application while the session check runs. Copy matches page.tsx. */
export default function Loading() {
  return (
    <AuthShell
      title="Become a teacher"
      intro="Fill this in to apply. The admin approves every teacher. Until then your account works as a student account."
      sideTitle="Teach live classes here"
      sidePoints={[
        'Run live classes with screen share, whiteboard and chat.',
        'Create courses with many classes, or a single class.',
        'Choose who can join and which recordings students can watch.',
      ]}
    >
      <LoadingRegion label="Loading…">
        <div className="form">
          <SkeletonField label={72} />
          <SkeletonField label={72} hint="70%" />
          <SkeletonField label={68} hint="45%" />
          <SkeletonField label={120} />
          <SkeletonButton size="lg" width="100%" />
          <p className="small muted">
            <SkeletonLine width="60%" />
          </p>
        </div>
      </LoadingRegion>
    </AuthShell>
  )
}
