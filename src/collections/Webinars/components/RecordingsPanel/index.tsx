'use client'

import { useRouter } from 'next/navigation'
import React, { useState, useTransition } from 'react'

import { Panel } from '@/components/ui/Panel'
import { useServerActions } from '@/providers/ServerActions'
import { unwrap } from '@/utilities/unwrap'
import { formatSeconds } from '@/utilities/formatSeconds'

import { liveErrorText } from '@/collections/Webinars/utilities/liveErrorText'
import { LocalTime } from '@/components/LocalTime'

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

const length = formatSeconds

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
  const { media, live } = useServerActions()
  const [items, setItems] = useState(recordings)
  const [syncing, setSyncing] = useState(false)
  const [message, setMessage] = useState<{
    kind: 'error' | 'success'
    text: string
  } | null>(null)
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
      await unwrap(media.setRecordingVisibility(item.id, !item.showToStudents))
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
      const res = await unwrap(live.syncRecordings(webinarId))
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
    <Panel
      title="Recordings"
      flush
      actions={
        realtimeReady ? (
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={syncing || refreshing}
            onClick={sync}
          >
            {syncing ? 'Checking…' : 'Check for recordings'}
          </button>
        ) : undefined
      }
    >
      {copying.length || message ? (
        <div className="panel-alerts">
          {copying.map((j) => (
            <div
              key={j.recordingId}
              className={`alert ${j.status === 'failed' ? 'alert-error' : 'alert-info'}`}
            >
              {j.status === 'failed'
                ? `A recording could not be saved${j.lastError ? `: ${j.lastError}` : ''}. \u201cCheck for recordings\u201d tries again.`
                : `A recording is being saved (${Math.round(j.progress * 100)}%).`}
            </div>
          ))}
          {message ? (
            <div className={`alert alert-${message.kind}`} role="status">
              {message.text}
            </div>
          ) : null}
        </div>
      ) : null}

      {items.length ? (
        <ul className="rows">
          {items.map((r) => (
            <li key={r.id} className="row no-thumb recording-row">
              <div>
                <h3>{r.title}</h3>
                <p className="meta">
                  <LocalTime iso={r.createdAt} />
                  {length(r.seconds) ? ` · ${length(r.seconds)}` : ''}
                </p>
              </div>
              <div className="side">
                {r.url ? (
                  <a className="btn btn-quiet btn-sm" href={r.url} target="_blank" rel="noreferrer">
                    Watch
                  </a>
                ) : null}
                <label className="switch-label">
                  <span>Show to students</span>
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
        <p className="panel-note">
          No recordings yet. Turn on recording during class, or switch on &ldquo;Record
          automatically&rdquo;. Students only see a recording after you switch on &ldquo;Show to
          students&rdquo;.
        </p>
      )}
    </Panel>
  )
}
