'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import React, { useEffect, useState, useTransition } from 'react'

import { api } from '@/lib/api'

import { ConfirmButton } from './ConfirmButton'
import { NOT_SET_UP, liveErrorText } from './errors'

type Status = 'draft' | 'scheduled' | 'live' | 'ended' | 'cancelled'

/** Start / end / cancel / delete a class, plus recording on/off while it is live. */
export function ClassControls({
  id,
  status,
  realtimeReady,
  canDelete,
}: {
  id: number
  status: Status
  realtimeReady: boolean
  canDelete: boolean
}) {
  const router = useRouter()
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  // Buttons stay disabled until the page has the new status (old buttons would act on stale state)
  const [refreshing, startRefresh] = useTransition()

  async function run(key: string, fn: () => Promise<unknown>, done?: string) {
    setBusy(key)
    setError(null)
    setNotice(null)
    try {
      await fn()
      if (done) setNotice(done)
      startRefresh(() => router.refresh())
    } catch (err) {
      setError(liveErrorText(err))
    } finally {
      setBusy(null)
    }
  }

  const start = (restart = false) =>
    run(
      'start',
      () =>
        api(`/webinars/${id}/start`, { method: 'POST', body: restart ? { restart: true } : {} }),
      'The class is live. Use "Enter class" to go in.',
    )
  const end = () =>
    run(
      'end',
      () => api(`/webinars/${id}/end`, { method: 'POST', body: {} }),
      'The class has ended. Recordings appear below once they are ready.',
    )
  const setStatus = (next: Status, done: string) =>
    run(next, () => api(`/webinars/${id}`, { method: 'PATCH', body: { status: next } }), done)
  const remove = async () => {
    setError(null)
    try {
      await api(`/webinars/${id}`, { method: 'DELETE' })
      router.push('/teacher/classes')
      router.refresh()
    } catch (err) {
      setError(liveErrorText(err))
    }
  }

  const b = busy !== null || refreshing

  return (
    <div className="stack" style={{ gap: '0.85rem' }}>
      <div className="inline-actions">
        {status === 'live' ? (
          <>
            <Link className="btn btn-primary" href={`/live/${id}`}>
              Enter class
            </Link>
            <ConfirmButton
              label="End class"
              confirmLabel="Yes, end it"
              question="End the class for everyone?"
              className="btn btn-ghost"
              disabled={b}
              onConfirm={end}
            />
          </>
        ) : null}
        {status === 'scheduled' ? (
          <button type="button" className="btn btn-primary" disabled={b} onClick={() => start()}>
            {busy === 'start' ? 'Starting…' : 'Start class'}
          </button>
        ) : null}
        {status === 'draft' ? (
          <button
            type="button"
            className="btn btn-primary"
            disabled={b}
            onClick={() =>
              setStatus('scheduled', 'Scheduled. Students with access can now see it.')
            }
          >
            {busy === 'scheduled' ? 'Scheduling…' : 'Schedule class'}
          </button>
        ) : null}
        {status === 'ended' ? (
          <button type="button" className="btn btn-ghost" disabled={b} onClick={() => start(true)}>
            {busy === 'start' ? 'Opening…' : 'Open the class again'}
          </button>
        ) : null}
        {status === 'cancelled' ? (
          <button
            type="button"
            className="btn btn-ghost"
            disabled={b}
            onClick={() => setStatus('draft', 'Restored as a draft. Schedule it when ready.')}
          >
            {busy === 'draft' ? 'Restoring…' : 'Restore as draft'}
          </button>
        ) : null}
        {status !== 'live' ? (
          <Link className="btn btn-ghost" href={`/teacher/classes/${id}/edit`}>
            Edit details
          </Link>
        ) : null}
      </div>

      {status === 'live' && realtimeReady ? <RecordingToggle id={id} /> : null}

      {!realtimeReady && (status === 'scheduled' || status === 'live') ? (
        <div className="alert alert-warning">{NOT_SET_UP}</div>
      ) : null}
      {/* The yellow box above already says this */}
      {error && !(error === NOT_SET_UP && !realtimeReady) ? (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      ) : null}
      {notice ? (
        <div className="alert alert-success" role="status">
          {notice}
        </div>
      ) : null}

      {status === 'scheduled' || status === 'draft' || canDelete ? (
        <div className="inline-actions" style={{ paddingTop: '0.25rem' }}>
          {status === 'scheduled' || status === 'draft' ? (
            <ConfirmButton
              label="Cancel class"
              confirmLabel="Yes, cancel"
              question="Cancel this class?"
              disabled={b}
              onConfirm={() => setStatus('cancelled', 'The class was cancelled.')}
            />
          ) : null}
          {canDelete && status !== 'live' ? (
            <ConfirmButton
              label="Delete"
              confirmLabel="Delete for good"
              question="Delete the class, its requests and attendance?"
              disabled={b}
              onConfirm={remove}
            />
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

type RecState = { recording: { id: string; status: string } | null }

function RecordingToggle({ id }: { id: number }) {
  const [state, setState] = useState<RecState | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let stop = false
    api<RecState>(`/webinars/${id}/recording`)
      .then((res) => !stop && setState(res))
      .catch((err) => !stop && setError(liveErrorText(err)))
    return () => {
      stop = true
    }
  }, [id])

  const recording = state?.recording && state.recording.status === 'RECORDING'

  async function toggle() {
    setBusy(true)
    setError(null)
    try {
      setState(
        await api<RecState>(`/webinars/${id}/recording`, {
          method: 'POST',
          body: { action: recording ? 'stop' : 'start' },
        }),
      )
    } catch (err) {
      setError(liveErrorText(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="switch-row" style={{ borderTop: 0, paddingBlock: 0 }}>
      <span className="text">
        <strong>{recording ? 'Recording is on' : 'Recording is off'}</strong>
        <span>
          {error ??
            (state?.recording && !recording
              ? `Last recording: ${state.recording.status.toLowerCase()}`
              : 'Saved to your recordings after the class.')}
        </span>
      </span>
      <button
        type="button"
        className="btn btn-ghost btn-sm"
        disabled={busy || state === null}
        onClick={toggle}
      >
        {busy ? 'Please wait…' : recording ? 'Stop recording' : 'Start recording'}
      </button>
    </div>
  )
}
