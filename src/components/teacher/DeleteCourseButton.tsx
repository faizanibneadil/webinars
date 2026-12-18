'use client'

import { useRouter } from 'next/navigation'
import React, { useState } from 'react'

import { useServerActions } from '@/components/actions/ServerActionsProvider'
import { unwrap } from '@/lib/actionResult'

import { ConfirmButton } from './ConfirmButton'

export function DeleteCourseButton({ id }: { id: number }) {
  const router = useRouter()
  const { courses } = useServerActions()
  const [error, setError] = useState<string | null>(null)
  return (
    <div className="danger-action">
      <ConfirmButton
        label="Delete course"
        confirmLabel="Delete for good"
        question="Delete this course?"
        onConfirm={async () => {
          setError(null)
          try {
            await unwrap(courses.remove(id))
            router.push('/teacher/courses')
            router.refresh()
          } catch (err) {
            setError(err instanceof Error ? err.message : 'Could not delete.')
          }
        }}
      />
      {error ? (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      ) : null}
    </div>
  )
}
