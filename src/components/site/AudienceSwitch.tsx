'use client'

import Link from 'next/link'
import React, { useState } from 'react'

import { IconCheck } from '../ui/icons'

const content = {
  teacher: {
    title: 'Run your classes your way',
    points: [
      'Create a full course with many classes, or a single class on its own.',
      'Choose who can join: all students, picked students, or approved enrollments.',
      'Invite co-hosts to teach with you.',
      'Let a student speak when they raise a hand.',
      'Decide which recordings your students can watch.',
    ],
    cta: 'Sign up as a teacher',
    href: '/signup?as=teacher',
  },
  student: {
    title: 'Learn live, then catch up anytime',
    points: [
      'See upcoming classes and join with one click.',
      'Ask questions in chat or raise your hand to speak.',
      'Follow along on the shared whiteboard.',
      'Watch recordings of classes your teacher shares.',
      'No payments. Just sign up and start learning.',
    ],
    cta: 'Sign up as a student',
    href: '/signup',
  },
} as const

type Who = keyof typeof content

export function AudienceSwitch() {
  const [who, setWho] = useState<Who>('student')
  const c = content[who]

  return (
    <div className="audience-panel">
      <div className="segmented" role="radiogroup" aria-label="Show features for">
        {(['student', 'teacher'] as const).map((value) => (
          <label key={value}>
            <input
              type="radio"
              name="audience"
              value={value}
              checked={who === value}
              onChange={() => setWho(value)}
            />
            {value === 'student' ? 'For students' : 'For teachers'}
          </label>
        ))}
      </div>
      <h3 style={{ fontSize: '1.5rem' }}>{c.title}</h3>
      <ul className="checklist">
        {c.points.map((p) => (
          <li key={p}>
            <IconCheck />
            <span>{p}</span>
          </li>
        ))}
      </ul>
      <div>
        <Link className="btn btn-dark btn-lg btn-pill" href={c.href}>
          {c.cta}
        </Link>
      </div>
    </div>
  )
}
