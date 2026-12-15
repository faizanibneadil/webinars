'use client'

import React from 'react'

export type AccessMode = 'all' | 'selected' | 'enrollment' | 'course'

const OPTIONS: { value: AccessMode; title: string; text: string }[] = [
  {
    value: 'course',
    title: 'Same as the course',
    text: 'Everyone who can attend the course can join.',
  },
  { value: 'all', title: 'All students', text: 'Any logged-in student can join.' },
  { value: 'selected', title: 'Only students I pick', text: 'Choose students by name below.' },
  {
    value: 'enrollment',
    title: 'Students I approve',
    text: 'Students ask to enroll and you approve each request.',
  },
]

export function AccessChoices({
  name,
  value,
  onChange,
  withCourse,
  error,
}: {
  name: string
  value: AccessMode
  onChange: (v: AccessMode) => void
  withCourse: boolean
  error?: string
}) {
  return (
    <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
      <legend className="label" style={{ marginBottom: '0.4rem' }}>
        Who can join
      </legend>
      <div className="choices">
        {OPTIONS.filter((o) => withCourse || o.value !== 'course').map((o) => (
          <label key={o.value} className="choice">
            <input
              type="radio"
              name={name}
              value={o.value}
              checked={value === o.value}
              onChange={() => onChange(o.value)}
            />
            <div>
              <strong>{o.title}</strong>
              <span>{o.text}</span>
            </div>
          </label>
        ))}
      </div>
      {error ? <span className="field-error">{error}</span> : null}
    </fieldset>
  )
}
