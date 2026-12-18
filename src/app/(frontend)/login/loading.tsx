import React from 'react'

import { AuthShell } from '@/components/auth/AuthShell'
import {
  LoadingRegion,
  SkeletonButton,
  SkeletonField,
  SkeletonLine,
} from '@/components/ui/Skeleton'

/** Log in while the session check runs: the same two-panel page with the form as a skeleton. */
export default function Loading() {
  return (
    <AuthShell
      title="Welcome back"
      intro="Log in with your username and password."
      sideTitle="Your classes are waiting"
      sidePoints={[
        'Join live classes from your dashboard.',
        'Watch recordings your teacher has shared.',
        'Teachers manage courses, classes and students.',
      ]}
    >
      <LoadingRegion label="Loading…">
        <div className="form">
          <SkeletonField label={72} />
          <SkeletonField label={68} />
          <SkeletonButton size="lg" width="100%" />
          <p className="small muted">
            <SkeletonLine width="60%" />
          </p>
        </div>
      </LoadingRegion>
    </AuthShell>
  )
}
