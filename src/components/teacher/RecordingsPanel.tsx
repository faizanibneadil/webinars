'use client'

import { useRouter } from 'next/navigation'
import React, { useState, useTransition } from 'react'

import { api } from '@/lib/api'

import { liveErrorText } from './errors'
import { LocalTime } from './LocalTime'

export type RecordingItem = {
  id: number
  title: string
  url: string | null
  showToStudents: boolean
  seconds: number | null
  createdAt: string
}

export type ImportItem = {
  recordingId: string
  status: 'pending' | 'done' | 'failed'
  progress: number
  lastError: string | null
}

const length = (s: number | null) => {
  if (!s) return null
  const h = Math.floor(s / 3600)
  const m = Math.round((s % 3600) / 60)
  return h ? `${h} h ${m} min` : `${Math.max(m, 1)} min`
}

/** Recordings of one class: watch, show to students, and fetch missing ones. */
export function RecordingsPanel({
  webinarId,
  recordings,
  imports,
  realtimeReady,
}: {
  webinarId: number
  recordings: RecordingItem[]
  imports: ImportItem[]
  realtimeReady: boolean
}) {
  const router = useRouter()
  const [items, setItems] = useState(recordings)
  const [syncing, setSyncing] = useState(false)
  const [message, setMessage] = useState<{ kind: 'error' | 'success'; text: string } | null>(null)
  const [toggling, setToggling] = useState<number | null>(null)
  const [refreshing, startRefresh] = useTransition()

  // Keep in step with fresh server data after router.refresh()
  const [lastProp, setLastProp] = useState(recordings)
  if (lastProp !== recordings) {
    setLastProp(recordings)
    setItems(recordings)
  }

  async function toggle(item: RecordingItem) {
    setToggling(item.id)
    setMessage(null)
    try {
      await api(`/media/${item.id}`, {
        method: 'PATCH',
        body: { showToStudents: !item.showToStudents },
      })
      setItems((list) =>
        list.map((r) => (r.id === item.id ? { ...r, showToStudents: !r.showToStudents } : r)),
      )
    } catch (err) {
      setMessage({ kind: 'error', text: liveErrorText(err) })
    } finally {
      setToggling(null)
    }
  }

  async function sync() {
    setSyncing(true)
    setMessage(null)
    try {
      const res = await api<{ results: unknown[] }>(`/webinars/${webinarId}/recordings/sync`, {
        method: 'POST',
        body: {},
      })
      setMessage({
        kind: 'success',
        text: res.results.length
          ? 'Checked for new recordings. Big files can take a few minutes to copy.'
          : 'No recordings found for this class yet.',
      })
      startRefresh(() => router.refresh())
    } catch (err) {
      setMessage({ kind: 'error', text: liveErrorText(err) })
    } finally {
      setSyncing(false)
    }
  }

  const copying = imports.filter((i) => i.status !== 'done')

  return (
    <section className="panel stack">
      <div className="section-title" style={{ marginBottom: 0 }}>
        <h2>Recordings</h2>
        {realtimeReady ? (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={syncing || refreshing}
            onClick={sync}
          >
            {syncing ? 'Checking…' : 'Check for recordings'}
          </button>
        ) : null}
      </div>

      {copying.length ? (
        <ul className="stack" style={{ listStyle: 'none', margin: 0, padding: 0, gap: '0.5rem' }}>
          {copying.map((j) => (
            <li
              key={j.recordingId}
              className={`alert ${j.status === 'failed' ? 'alert-error' : 'alert-info'}`}
            >
              {j.status === 'failed'
                ? `A recording could not be saved${j.lastError ? `: ${j.lastError}` : ''}. "Check for recordings" tries again.`
                : `A recording is being saved (${Math.round(j.progress * 100)}%).`}
            </li>
          ))}
        </ul>
      ) : null}

      {items.length ? (
        <ul className="rows" style={{ border: 0 }}>
          {items.map((r) => (
            <li key={r.id} className="row no-thumb" style={{ paddingInline: 0 }}>
              <div>
                <h3>{r.title}</h3>
                <p className="meta">
                  <LocalTime iso={r.createdAt} />
                  {length(r.seconds) ? ` · ${length(r.seconds)}` : ''}
                </p>
              </div>
              <div className="side">
                {r.url ? (
                  <a className="btn btn-ghost btn-sm" href={r.url} target="_blank" rel="noreferrer">
                    Watch
                  </a>
                ) : null}
                <label className="inline-actions" style={{ alignItems: 'center', gap: '0.5rem' }}>
                  <span className="small">Show to students</span>
                  <input
                    type="checkbox"
                    role="switch"
                    className="switch"
                    checked={r.showToStudents}
                    disabled={toggling === r.id}
                    onChange={() => toggle(r)}
                  />
                </label>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted small">
          No recordings yet. Turn on recording during class, or switch on &ldquo;Record
          automatically&rdquo;. Students only see a recording after you switch on &ldquo;Show to
          students&rdquo;.
        </p>
      )}

      {message ? (
        <div className={`alert alert-${message.kind}`} role="status">
          {message.text}
        </div>
      ) : null}
    </section>
  )
}
