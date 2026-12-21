import Link from 'next/link'
import React from 'react'

import { IconClock } from '@/components/ui/icons'
import type { TeacherGate } from '@/utilities/requireTeacher'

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
    <section className="panel empty gate-view">
      <IconClock />
      <h1>{gate.reason === 'pending' ? 'Almost there' : 'Teacher tools are not available'}</h1>
      <p>{text}</p>
      {gate.user.role === 'student' ? (
        <Link className="btn btn-primary" href="/student">
          Go to my classes
        </Link>
      ) : null}
    </section>
  )
}
