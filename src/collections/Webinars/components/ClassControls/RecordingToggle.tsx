'use client'

import React, { useEffect, useState } from 'react'

import { liveErrorText } from '@/collections/Webinars/utilities/liveErrorText'
import { useServerActions } from '@/providers/ServerActions'
import type { RecordingState } from '@/services/liveClass/types'
import { unwrap } from '@/utilities/unwrap'

import { recordingLabel } from './recordingLabel'
import { recordingStartError } from './recordingStartError'

/** The cloud recorder needs some seconds to begin, so its state is read again until it has. */
const RECHECK_MS = 5000

/** Recording on/off on the class page while the class is live. */
export function RecordingToggle({ id }: { id: number }) {
  const { live } = useServerActions()
  const [state, setState] = useState<{ recording: RecordingState } | null>(null)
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

  // Each answer is a new state object, so a recording that is still starting is asked about again
  useEffect(() => {
    if (busy || state?.recording?.status !== 'INVOKED') return
    let stop = false
    const timer = setTimeout(() => {
      unwrap(live.getRecording(id))
        .then((res) => {
          if (stop) return
          setState(res)
          // Still starting: an error from a refused Stop stays readable
          if (res.recording?.status !== 'INVOKED') setError(recordingStartError(res.recording))
        })
        // A failed check is not the teacher's problem: keep the last state and try again
        .catch(() => !stop && setState({ ...state }))
    }, RECHECK_MS)
    return () => {
      stop = true
      clearTimeout(timer)
    }
  }, [id, live, state, busy])

  const { running, title, note } = recordingLabel(state?.recording ?? null)

  async function toggle() {
    setBusy(true)
    setError(null)
    try {
      setState(await unwrap(live.setRecording(id, running ? 'stop' : 'start')))
    } catch (err) {
      setError(liveErrorText(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="switch-row recording-toggle">
      <span className="text" role="status">
        <strong>{title}</strong>
        <span>{error ?? note}</span>
      </span>
      <button
        type="button"
        className="btn btn-secondary btn-sm"
        disabled={busy || state === null}
        onClick={toggle}
      >
        {busy ? 'Please wait…' : running ? 'Stop recording' : 'Start recording'}
      </button>
    </div>
  )
}
