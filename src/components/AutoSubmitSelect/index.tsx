'use client'

import React from 'react'

/** A filter <select> that submits its form as soon as the choice changes (no Search button). */
export function AutoSubmitSelect(
  props: Omit<React.SelectHTMLAttributes<HTMLSelectElement>, 'onChange' | 'className'>,
) {
  return (
    <select
      {...props}
      className="input"
      onChange={(e) => {
        const form = e.currentTarget.form
        if (!form) return
        // Leave empty fields (like a blank search) out of the URL.
        const empty = [...form.elements].filter(
          (el): el is HTMLInputElement =>
            el instanceof HTMLInputElement && !!el.name && !el.disabled && el.value === '',
        )
        empty.forEach((el) => (el.disabled = true))
        form.requestSubmit()
        empty.forEach((el) => (el.disabled = false))
      }}
    />
  )
}
