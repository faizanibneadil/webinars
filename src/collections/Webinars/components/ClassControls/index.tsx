'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import React, { useEffect, useRef, useState, useTransition } from 'react'

import { DateBlock } from '@/components/ui/DateBlock'
import { IconArrowLeft, IconX } from '@/components/ui/icons'
import { Menu, MenuItem } from '@/components/ui/Menu'
import { useServerActions } from '@/providers/ServerActions'
import { ApiError, unwrap } from '@/utilities/unwrap'

import { NOT_SET_UP, liveErrorText } from '@/collections/Webinars/utilities/liveErrorText'

type Status = 'draft' | 'scheduled' | 'live' | 'ended' | 'cancelled'

type Confirm = { question: string; label: string; run: () => Promise<void> | void }

/**
 * Header of a class page: back link, date block, title, status and the actions (start,
 * schedule, enter, edit; end, cancel and delete sit in the overflow menu and ask first),
 * plus recording on/off while the class is live.
 */
export function ClassControls({
  id,
  status,
  realtimeReady,
  canDelete,
  isAdmin,
  title,
  startTime,
  live,
  badge,
  meta,
}: {
  id: number
  status: Status
  realtimeReady: boolean
  canDelete: boolean
  /** Admins may end a class whose room cannot be closed */
  isAdmin: boolean
  title: string
  startTime: string
  /** Shown as live in the date block */
  live: boolean
  badge: React.ReactNode
  meta: React.ReactNode
}) {
  const router = useRouter()
  const { live: liveActions, webinars } = useServerActions()
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [roomNotClosed, setRoomNotClosed] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [confirm, setConfirm] = useState<Confirm | null>(null)
  const [confirming, setConfirming] = useState(false)
  const keepRef = useRef<HTMLButtonElement>(null)
  // The menu closes when an item is picked; move focus to the question so keyboard users land there
  useEffect(() => {
    if (confirm) keepRef.current?.focus()
  }, [confirm])
  // Buttons stay disabled until the page has the new status (old buttons would act on stale state)
  const [refreshing, startRefresh] = useTransition()

  async function run(key: string, fn: () => Promise<unknown>, done?: string) {
    setBusy(key)
    setError(null)
    setNotice(null)
    setRoomNotClosed(false)
    try {
      await fn()
      if (done) setNotice(done)
      startRefresh(() => router.refresh())
    } catch (err) {
      setError(liveErrorText(err))
      setRoomNotClosed(err instanceof ApiError && err.code === 'room_not_closed')
    } finally {
      setBusy(null)
    }
  }

  const start = (restart = false) =>
    run(
      'start',
      () => unwrap(liveActions.start(id, { restart })),
      'The class is live. Use \u201cEnter class\u201d to go in.',
    )
  const end = () =>
    run(
      'end',
      () => unwrap(liveActions.end(id)),
      'The class has ended. Recordings appear below once they are ready.',
    )
  const endAnyway = () =>
    run('end', () => unwrap(liveActions.end(id, { force: true })), 'The class is marked as ended.')
  const setStatus = (next: Status, done: string) =>
    run(next, () => unwrap(webinars.setStatus(id, next)), done)
  const remove = async () => {
    setError(null)
    try {
      await unwrap(webinars.remove(id))
      router.push('/teacher/classes')
      router.refresh()
    } catch (err) {
      setError(liveErrorText(err))
    }
  }

  const ask = (c: Confirm) => {
    setError(null)
    setNotice(null)
    setConfirm(c)
  }

  const b = busy !== null || refreshing || confirming
  const canCancel = status === 'scheduled' || status === 'draft'
  const canRemove = canDelete && status !== 'live'
  const hasMenu = status === 'live' || canCancel || canRemove

  return (
    <>
      <header className="page-head detail-head">
        <div>
          <Link className="back-link" href="/teacher/classes">
            <IconArrowLeft />
            All classes
          </Link>
          <div className="detail-title">
            <DateBlock iso={startTime} live={live} />
            <div>
              <div className="page-title-row">
                <h1>{title}</h1>
                {badge}
              </div>
              <p>{meta}</p>
            </div>
          </div>
        </div>
        <div className="actions">
          {status !== 'live' ? (
            <Link className="btn btn-secondary" href={`/teacher/classes/${id}/edit`}>
              Edit
            </Link>
          ) : null}
          {status === 'live' ? (
            <Link className="btn btn-primary" href={`/live/${id}`}>
              Enter class
            </Link>
          ) : null}
          {status === 'scheduled' ? (
            <button
              type="button"
              className="btn btn-primary"
              disabled={b || !realtimeReady}
              aria-describedby={realtimeReady ? undefined : 'live-not-set-up'}
              onClick={() => start()}
            >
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
            <button
              type="button"
              className="btn btn-secondary"
              disabled={b}
              onClick={() => start(true)}
            >
              {busy === 'start' ? 'Opening…' : 'Open the class again'}
            </button>
          ) : null}
          {status === 'cancelled' ? (
            <button
              type="button"
              className="btn btn-secondary"
              disabled={b}
              onClick={() => setStatus('draft', 'Restored as a draft. Schedule it when ready.')}
            >
              {busy === 'draft' ? 'Restoring…' : 'Restore as draft'}
            </button>
          ) : null}
          {hasMenu ? (
            <Menu label="More class actions" triggerClassName="btn btn-secondary btn-icon">
              {status === 'live' ? (
                <MenuItem
                  disabled={b}
                  onSelect={() =>
                    ask({ question: 'End the class for everyone?', label: 'End class', run: end })
                  }
                >
                  End class
                </MenuItem>
              ) : null}
              {canCancel ? (
                <MenuItem
                  danger
                  disabled={b}
                  onSelect={() =>
                    ask({
                      question: 'Cancel this class? Students will see it as cancelled.',
                      label: 'Cancel class',
                      run: () => setStatus('cancelled', 'The class was cancelled.'),
                    })
                  }
                >
                  Cancel class
                </MenuItem>
              ) : null}
              {canRemove ? (
                <MenuItem
                  danger
                  disabled={b}
                  onSelect={() =>
                    ask({
                      question:
                        'Delete this class? It moves to the trash; only an admin can bring it back.',
                      label: 'Delete class',
                      run: remove,
                    })
                  }
                >
                  Delete class
                </MenuItem>
              ) : null}
            </Menu>
          ) : null}
        </div>
      </header>

      {confirm ? (
        <div className="alert alert-warning confirm-bar" role="alert">
          <span>{confirm.question}</span>
          <span className="inline-actions">
            <button
              ref={keepRef}
              type="button"
              className="btn btn-sm btn-quiet"
              disabled={confirming}
              onClick={() => setConfirm(null)}
            >
              <IconX />
              Keep it
            </button>
            <button
              type="button"
              className="btn btn-sm btn-danger"
              disabled={confirming}
              onClick={async () => {
                setConfirming(true)
                try {
                  await confirm.run()
                } finally {
                  setConfirming(false)
                  setConfirm(null)
                }
              }}
            >
              {confirming ? 'Working…' : confirm.label}
            </button>
          </span>
        </div>
      ) : null}

      {!realtimeReady && (status === 'scheduled' || status === 'live') ? (
        <div id="live-not-set-up" className="alert alert-warning detail-callout">
          {NOT_SET_UP}
        </div>
      ) : null}
      {/* The yellow box above already says this */}
      {error && !(error === NOT_SET_UP && !realtimeReady) ? (
        <div className="alert alert-error confirm-bar" role="alert">
          <span>{error}</span>
          {isAdmin && roomNotClosed ? (
            <button
              type="button"
              className="btn btn-sm btn-danger"
              disabled={b}
              onClick={() =>
                ask({
                  question:
                    'Mark this class as ended? Its room may still be open: people inside can stay until they leave, and a recording may go on.',
                  label: 'End anyway',
                  run: endAnyway,
                })
              }
            >
              End anyway
            </button>
          ) : null}
        </div>
      ) : null}
      {notice ? (
        <div className="alert alert-success detail-callout" role="status">
          {notice}
        </div>
      ) : null}

      {status === 'live' && realtimeReady ? (
        <div className="panel detail-callout">
          {/* A failed End may have stopped the recording: read its state again */}
          <RecordingToggle key={String(roomNotClosed)} id={id} />
        </div>
      ) : null}
    </>
  )
}

type RecState = { recording: { id: string; status: string } | null }

function RecordingToggle({ id }: { id: number }) {
  const { live } = useServerActions()
  const [state, setState] = useState<RecState | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let stop = false
    unwrap(live.getRecording(id))
      .then((res) => !stop && setState(res))
      .catch((err) => !stop && setError(liveErrorText(err)))
    return () => {
      stop = true
    }
  }, [id, live])

  const recording = state?.recording && state.recording.status === 'RECORDING'

  async function toggle() {
    setBusy(true)
    setError(null)
    try {
      setState(await unwrap(live.setRecording(id, recording ? 'stop' : 'start')))
    } catch (err) {
      setError(liveErrorText(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="switch-row recording-toggle">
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
        className="btn btn-secondary btn-sm"
        disabled={busy || state === null}
        onClick={toggle}
      >
        {busy ? 'Please wait…' : recording ? 'Stop recording' : 'Start recording'}
      </button>
    </div>
  )
}
