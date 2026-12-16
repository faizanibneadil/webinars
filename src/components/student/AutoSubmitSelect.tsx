'use client'

import React from 'react'

/** A filter <select> that submits its form as soon as the choice changes (no Search button). */
export function AutoSubmitSelect(
  props: Omit<React.SelectHTMLAttributes<HTMLSelectElement>, 'onChange' | 'className'>,
) {
  return (
    <select {...props} className="input" onChange={(e) => e.currentTarget.form?.requestSubmit()} />
  )
}
