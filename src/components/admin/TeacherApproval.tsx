'use client'

import { useRouter } from 'next/navigation'
import React, { useState, useTransition } from 'react'

import { api } from '@/lib/api'

import { ConfirmButton } from '../teacher/ConfirmButton'

type Status = 'none' | 'pending' | 'approved' | 'rejected'

/**
 * Admin actions on one person's teacher account (PATCH /api/users/:id teacherStatus).
 * The users hook keeps the role in step: approved -> teacher, anything else -> student.
 */
export function TeacherApproval({
  id,
  status,
  role,
}: {
  id: number
  status: Status
  role: 'admin' | 'teacher' | 'student'
}) {
  const router = useRouter()
  const [busy, setBusy] = useState<Status | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [refreshing, startRefresh] = useTransition()

  if (role === 'admin') return null

  async function set(next: Status) {
    setBusy(next)
    setError(null)
    try {
      await api(`/users/${id}`, { method: 'PATCH', body: { teacherStatus: next } })
      startRefresh(() => router.refresh())
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update.')
    } finally {
      setBusy(null)
    }
  }

  const off = busy !== null || refreshing

  return (
    <div className="inline-actions" style={{ alignItems: 'center' }}>
      {status === 'pending' || status === 'rejected' ? (
        <button
          type="button"
          className="btn btn-dark btn-sm"
          disabled={off}
          onClick={() => set('approved')}
        >
          {busy === 'approved' ? 'Approving…' : 'Approve'}
        </button>
      ) : null}
      {status === 'pending' ? (
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          disabled={off}
          onClick={() => set('rejected')}
        >
          {busy === 'rejected' ? 'Saving…' : 'Reject'}
        </button>
      ) : null}
      {status === 'rejected' ? (
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          disabled={off}
          onClick={() => set('none')}
        >
          {busy === 'none' ? 'Saving…' : 'Let them ask again'}
        </button>
      ) : null}
      {status === 'approved' ? (
        <ConfirmButton
          label="Remove teacher access"
          confirmLabel="Remove"
          question="They become a student again. Their classes stay. Continue?"
          disabled={off}
          onConfirm={() => set('rejected')}
        />
      ) : null}
      {error ? <span className="field-error">{error}</span> : null}
    </div>
  )
}
