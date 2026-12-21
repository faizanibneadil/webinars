'use client'

import { useEffect, useRef } from 'react'

/**
 * Keeps focused fields clear of the sticky save bar, and after a failed submit, move focus to the first invalid field so keyboard and screen reader
 * users land on it. Only runs when new errors appear (clearing one error never moves focus).
 */
export function useFocusFirstError(errors: Record<string, string>) {
  const formRef = useRef<HTMLFormElement>(null)
  const prev = useRef(errors)
  useEffect(() => {
    const added = Object.keys(errors).some((k) => !(k in prev.current))
    prev.current = errors
    if (!added) return
    formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
  }, [errors])

  // Browsers don't always honour scroll-padding when moving focus, so nudge a focused field
  // up if it ends under the sticky save bar.
  useEffect(() => {
    const form = formRef.current
    if (!form) return
    const onFocus = (e: FocusEvent) => {
      const el = e.target as HTMLElement
      const bar = form.querySelector('.form-bar')
      if (!bar || bar.contains(el)) return
      // Wait a frame so the browser's own focus scrolling has happened first
      requestAnimationFrame(() => {
        const barTop = bar.getBoundingClientRect().top
        const r = el.getBoundingClientRect()
        const bottom = Math.min(r.bottom, r.top + 48)
        if (bottom > barTop - 8) window.scrollBy({ top: bottom - barTop + 16 })
      })
    }
    form.addEventListener('focusin', onFocus)
    return () => form.removeEventListener('focusin', onFocus)
  }, [])
  return formRef
}
