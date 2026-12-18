import React from 'react'

import { AuthShell } from '@/components/auth/AuthShell'
import {
  LoadingRegion,
  SkeletonButton,
  SkeletonField,
  SkeletonLine,
} from '@/components/ui/Skeleton'

/** Sign up while the session check runs: the same two-panel page with the form as a skeleton. */
export default function Loading() {
  return (
    <AuthShell
      title="Create your account"
      intro="It is free. No email or payment needed."
      sideTitle="Learn live, from anywhere"
      sidePoints={[
        'Live classes with whiteboard, chat and raised hands.',
        'Recordings to watch again after class.',
        'Join single classes or full courses.',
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
