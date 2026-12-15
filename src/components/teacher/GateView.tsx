import Link from 'next/link'
import React from 'react'

import { IconClock } from '@/components/ui/icons'
import type { TeacherGate } from '@/lib/teacher'

/** Shown on /teacher pages to teachers who are not (or no longer) approved. */
export function GateView({ gate: g }: { gate: TeacherGate }) {
  const gate = g as Extract<TeacherGate, { ok: false }>
  const text =
    gate.reason === 'pending'
      ? 'Your teacher account is waiting for admin approval. Once approved, you can create courses and run live classes from here. Refresh this page after you hear back.'
      : gate.reason === 'rejected'
        ? 'Your teacher request was not approved. Please contact the admin if you think this is a mistake.'
        : 'Your teacher access is switched off right now. Please contact the admin.'
  return (
    <section className="panel empty" style={{ maxWidth: 640, marginInline: 'auto' }}>
      <IconClock />
      <h1 style={{ fontSize: 'var(--text-heading)' }}>
        {gate.reason === 'pending' ? 'Almost there' : 'Teacher tools are not available'}
      </h1>
      <p>{text}</p>
      {gate.user.role === 'student' ? (
        <Link className="btn btn-dark" href="/student">
          Go to my classes
        </Link>
      ) : null}
    </section>
  )
}
