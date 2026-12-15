'use client'

import React, { useEffect, useId, useRef, useState } from 'react'

import { api } from '@/lib/api'

export type PickedPerson = { id: number; name: string | null; username: string }

type Props = {
  label: string
  hint?: string
  kind: 'student' | 'teacher'
  value: PickedPerson[]
  onChange: (next: PickedPerson[]) => void
  /** Ids that can't be picked (e.g. the host) */
  exclude?: number[]
  error?: string
}

const show = (p: PickedPerson) => p.name || p.username

/** Search students or approved teachers by name/username and pick several. */
export function PeoplePicker({ label, hint, kind, value, onChange, exclude = [], error }: Props) {
  const id = useId()
  const [q, setQ] = useState('')
  const [results, setResults] = useState<PickedPerson[]>([])
  const [loading, setLoading] = useState(false)
  const [open, setOpen] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const box = useRef<HTMLDivElement>(null)

  // Ids the server should leave out, so the 20 results are all people not picked yet
  const skip = [...new Set([...value.map((p) => p.id), ...exclude])].sort((a, b) => a - b)
  const skipKey = skip.join(',')

  // Close the list on a click outside the picker
  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', onDown)
    return () => document.removeEventListener('pointerdown', onDown)
  }, [open])

  useEffect(() => {
    if (!open) return
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(async () => {
      setLoading(true)
      try {
        const res = await api<{ docs: PickedPerson[] }>(
          `/directory/users?kind=${kind}&q=${encodeURIComponent(q)}` +
            (skipKey ? `&exclude=${skipKey}` : ''),
        )
        setResults(res.docs)
        setLoadError(null)
      } catch (err) {
        setLoadError(err instanceof Error ? err.message : 'Could not search.')
      } finally {
        setLoading(false)
      }
    }, 250)
    return () => {
      if (timer.current) clearTimeout(timer.current)
    }
  }, [q, kind, open, skipKey])

  const pickedIds = new Set(value.map((p) => p.id))
  const visible = results.filter((r) => !pickedIds.has(r.id) && !exclude.includes(r.id))

  return (
    <div
      className="field picker"
      ref={box}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open) {
          e.preventDefault()
          setOpen(false)
        }
      }}
      onBlur={(e) => {
        // Keyboard users: close once focus leaves the whole picker
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOpen(false)
      }}
    >
      <label htmlFor={id}>{label}</label>
      {hint ? <span className="hint">{hint}</span> : null}
      {value.length ? (
        <ul className="picked" aria-label={`Chosen ${kind}s`}>
          {value.map((p) => (
            <li key={p.id}>
              <span title={`${show(p)} (@${p.username})`}>{show(p)}</span>
              <button
                type="button"
                aria-label={`Remove ${show(p)}`}
                onClick={() => onChange(value.filter((v) => v.id !== p.id))}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <input
        id={id}
        className="input"
        type="search"
        placeholder={kind === 'student' ? 'Search students by name or username' : 'Search teachers'}
        value={q}
        autoComplete="off"
        aria-invalid={error ? true : undefined}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onChange={(e) => {
          setQ(e.target.value)
          setOpen(true)
        }}
      />
      {open ? (
        <ul className="picker-results" aria-live="polite">
          {loadError ? (
            <li className="field-error" style={{ padding: '0.6rem 0.75rem' }}>
              {loadError}
            </li>
          ) : loading && !results.length ? (
            <li className="muted small" style={{ padding: '0.6rem 0.75rem' }}>
              Searching…
            </li>
          ) : visible.length ? (
            visible.map((r) => (
              <li key={r.id}>
                <button
                  type="button"
                  onClick={() => {
                    onChange([...value, r])
                    setQ('')
                    setOpen(false)
                  }}
                >
                  <strong>{show(r)}</strong>
                  <span className="muted">@{r.username}</span>
                </button>
              </li>
            ))
          ) : (
            <li className="muted small" style={{ padding: '0.6rem 0.75rem' }}>
              {q ? 'Nobody found.' : `No more ${kind}s to add.`}
            </li>
          )}
        </ul>
      ) : null}
      {error ? <span className="field-error">{error}</span> : null}
    </div>
  )
}
