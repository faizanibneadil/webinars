'use client'

import { useRouter } from 'next/navigation'
import React, { useState, useSyncExternalStore } from 'react'

import { useServerActions } from '@/providers/ServerActions'
import type { WebinarInput } from '@/actions/webinars'
import { ApiError, unwrap } from '@/utilities/unwrap'

import { AccessChoices, type AccessMode } from '@/components/AccessChoices'
import { PeoplePicker, type PickedPerson } from '@/components/PeoplePicker'
import { ThumbnailField, type Thumb } from '@/components/ThumbnailField'
import { scrollIntoView } from '@/utilities/scrollIntoView'
import { useFocusFirstError } from '@/utilities/useFocusFirstError'

export type WebinarFormValues = {
  id?: number
  title: string
  description: string
  topic: string
  thumbnail: Thumb
  startTime: string | null
  duration: number
  course: number | null
  accessMode: AccessMode
  selectedStudents: PickedPerson[]
  coHosts: PickedPerson[]
  features: { whiteboard: boolean; autoRecording: boolean; chat: boolean; attendance: boolean }
  status: 'draft' | 'scheduled' | 'live' | 'ended' | 'cancelled'
}

type CourseOption = { id: number; title: string }

/** ISO -> value for <input type="datetime-local"> in the browser's time zone */
const noopSubscribe = () => () => {}

const toLocalInput = (iso: string | null) => {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

const FEATURES: { key: keyof WebinarFormValues['features']; title: string; text: string }[] = [
  { key: 'whiteboard', title: 'Whiteboard', text: 'Draw and explain on a shared board.' },
  { key: 'chat', title: 'Chat', text: 'Students can send messages during class.' },
  {
    key: 'autoRecording',
    title: 'Record automatically',
    text: 'Recording starts as soon as the class starts.',
  },
  {
    key: 'attendance',
    title: 'Track attendance',
    text: 'Keep a list of who joined and for how long.',
  },
]

export function WebinarForm({
  initial,
  courses,
  hostId,
}: {
  initial: WebinarFormValues
  courses: CourseOption[]
  /** The host can't be a co-host */
  hostId: number | null
}) {
  const router = useRouter()
  const { webinars } = useServerActions()
  const isEdit = Boolean(initial.id)
  const [v, setV] = useState(initial)
  // The server renders in UTC and the browser in its own time zone, so the start time
  // (and the earliest allowed time) are only filled in once the page runs in the browser
  const inBrowser = useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  )
  const [editedStart, setStartLocal] = useState<string | null>(null)
  const startLocal = editedStart ?? (inBrowser ? toLocalInput(initial.startTime) : '')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const formRef = useFocusFirstError(errors)
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState<string | null>(null)
  // Computed once in the browser (re-renders don't move it forward)
  const [mountedAt] = useState(() => new Date().toISOString())
  const minStart = !isEdit && inBrowser ? toLocalInput(mountedAt) : undefined

  const set = <K extends keyof WebinarFormValues>(key: K, value: WebinarFormValues[K]) =>
    setV((prev) => ({ ...prev, [key]: value }))

  function changeCourse(raw: string) {
    const course = raw ? Number(raw) : null
    setV((prev) => ({
      ...prev,
      course,
      accessMode: course
        ? !isEdit && prev.accessMode === 'all'
          ? 'course'
          : prev.accessMode
        : prev.accessMode === 'course'
          ? 'all'
          : prev.accessMode,
    }))
  }

  async function save(nextStatus?: WebinarFormValues['status']) {
    const errs: Record<string, string> = {}
    if (!v.title.trim()) errs.title = 'Give the class a title.'
    if (!startLocal) errs.startTime = 'Pick a start date and time.'
    const start = startLocal ? new Date(startLocal) : null
    if (start && Number.isNaN(start.getTime())) errs.startTime = 'Pick a valid date and time.'
    if (!(v.duration >= 5 && v.duration <= 600)) errs.duration = 'Between 5 and 600 minutes.'
    else if (!Number.isInteger(v.duration)) errs.duration = 'Use whole minutes (for example 45).'
    // A new or moved start time must be in the future (the server checks this too)
    const startMoved =
      !isEdit ||
      (start && initial.startTime && start.getTime() !== new Date(initial.startTime).getTime())
    const closed = v.status === 'ended' || v.status === 'cancelled'
    if (
      start &&
      !errs.startTime &&
      startMoved &&
      !closed &&
      start.getTime() < Date.now() - 5 * 60_000
    ) {
      errs.startTime = 'Pick a start time in the future.'
    }
    if (v.accessMode === 'selected' && !v.selectedStudents.length) {
      errs.selectedStudents = 'Pick at least one student, or choose another option.'
    }
    setErrors(errs)
    setFormError(null)
    if (Object.keys(errs).length) return

    const body: WebinarInput = {
      title: v.title.trim(),
      description: v.description.trim() || null,
      topic: v.topic.trim() || null,
      thumbnail: v.thumbnail?.id ?? null,
      startTime: start!.toISOString(),
      duration: v.duration,
      course: v.course,
      accessMode: v.accessMode,
      selectedStudents: v.selectedStudents.map((p) => p.id),
      coHosts: v.coHosts.map((p) => p.id),
      features: v.features,
    }
    if (nextStatus) body.status = nextStatus

    setSaving(nextStatus ?? 'save')
    try {
      const saved = await unwrap(webinars.save(isEdit ? v.id! : null, body))
      router.push(`/teacher/classes/${saved.id}`)
      router.refresh()
    } catch (err) {
      if (err instanceof ApiError) {
        setErrors(err.fields)
        setFormError(
          Object.keys(err.fields).length ? 'Please fix the highlighted fields.' : err.message,
        )
      } else setFormError('Could not save. Please try again.')
      setSaving(null)
    }
  }

  const busy = saving !== null
  const isDraft = v.status === 'draft'

  const fieldError = (key: string) =>
    errors[key] ? <span className="field-error">{errors[key]}</span> : null

  return (
    <form
      ref={formRef}
      className="settings-form"
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        save(isEdit ? undefined : 'scheduled')
      }}
    >
      <div className="settings-grid">
        <section className="panel settings-panel" aria-labelledby="w-about">
          <h2 id="w-about">About the class</h2>
          <div className="field">
            <label htmlFor="w-title">Title</label>
            <input
              id="w-title"
              className="input"
              value={v.title}
              maxLength={200}
              aria-invalid={errors.title ? true : undefined}
              onChange={(e) => set('title', e.target.value)}
            />
            {fieldError('title')}
          </div>
          <div className="field-row">
            <div className="field">
              <label htmlFor="w-start">Starts</label>
              <input
                id="w-start"
                className="input"
                type="datetime-local"
                value={startLocal}
                aria-invalid={errors.startTime ? true : undefined}
                aria-describedby="w-start-hint"
                min={minStart}
                onChange={(e) => setStartLocal(e.target.value)}
              />
              <span className="hint" id="w-start-hint">
                In your own time zone.
              </span>
              {fieldError('startTime')}
            </div>
            <div className="field">
              <label htmlFor="w-duration">Length (min)</label>
              <input
                id="w-duration"
                className="input"
                type="number"
                min={5}
                max={600}
                step={5}
                value={Number.isFinite(v.duration) ? v.duration : ''}
                aria-invalid={errors.duration ? true : undefined}
                onChange={(e) => set('duration', e.target.valueAsNumber)}
              />
              {fieldError('duration')}
            </div>
          </div>
          <div className="field">
            <label htmlFor="w-topic">Topic</label>
            <input
              id="w-topic"
              className="input"
              value={v.topic}
              maxLength={120}
              placeholder="For example: Algebra, Chapter 3"
              onChange={(e) => set('topic', e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="w-desc">Description</label>
            <textarea
              id="w-desc"
              className="input"
              value={v.description}
              maxLength={5000}
              placeholder="What will students learn?"
              onChange={(e) => set('description', e.target.value)}
            />
          </div>
          <ThumbnailField value={v.thumbnail} onChange={(t) => set('thumbnail', t)} alt={v.title} />
        </section>

        <div className="settings-side">
          <section className="panel settings-panel" aria-labelledby="w-access-title">
            <h2 id="w-access-title">Course and access</h2>
            <div className="field">
              <label htmlFor="w-course">Course</label>
              <select
                id="w-course"
                className="input"
                value={v.course ?? ''}
                aria-invalid={errors.course ? true : undefined}
                onChange={(e) => changeCourse(e.target.value)}
              >
                <option value="">No course, a single class</option>
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>
              {fieldError('course')}
            </div>
            <AccessChoices
              name="w-access"
              value={v.accessMode}
              withCourse={Boolean(v.course)}
              onChange={(m) => set('accessMode', m)}
              error={errors.accessMode}
            />
            {v.accessMode === 'selected' ? (
              <PeoplePicker
                label="Students who can join"
                kind="student"
                value={v.selectedStudents}
                onChange={(p) => {
                  set('selectedStudents', p)
                  if (p.length) setErrors(({ selectedStudents: _drop, ...rest }) => rest)
                }}
                error={errors.selectedStudents}
              />
            ) : null}
            <PeoplePicker
              label="Co-hosts"
              hint="Other approved teachers who can present and manage this class."
              kind="teacher"
              value={v.coHosts}
              exclude={hostId ? [hostId] : []}
              onChange={(p) => set('coHosts', p)}
              error={errors.coHosts}
            />
          </section>

          <section className="panel settings-panel" aria-labelledby="w-features">
            <h2 id="w-features">In the class</h2>
            <div className="switch-list">
              {FEATURES.map((f) => (
                <label key={f.key} className="switch-row">
                  <span className="text">
                    <strong>{f.title}</strong>
                    <span>{f.text}</span>
                  </span>
                  <input
                    type="checkbox"
                    role="switch"
                    className="switch"
                    checked={v.features[f.key]}
                    onChange={(e) => set('features', { ...v.features, [f.key]: e.target.checked })}
                  />
                </label>
              ))}
            </div>
          </section>
        </div>
      </div>

      {formError ? (
        <div ref={scrollIntoView} className="alert alert-error form-error" role="alert">
          {formError}
        </div>
      ) : null}

      <div className="form-bar">
        <p className="form-bar-note">
          {!isEdit || isDraft
            ? 'Drafts are hidden from students until you schedule them.'
            : v.status === 'scheduled'
              ? 'Students with access see changes right away.'
              : 'Changes are saved to this class.'}
        </p>
        <div className="form-bar-actions">
          {!isEdit ? (
            <>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={busy}
                onClick={() => save('draft')}
              >
                {saving === 'draft' ? 'Saving…' : 'Save as draft'}
              </button>
              <button type="submit" className="btn btn-primary" disabled={busy}>
                {saving === 'scheduled' ? 'Scheduling…' : 'Schedule class'}
              </button>
            </>
          ) : isDraft ? (
            <>
              <button type="submit" className="btn btn-secondary" disabled={busy}>
                {saving === 'save' ? 'Saving…' : 'Save draft'}
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy}
                onClick={() => save('scheduled')}
              >
                {saving === 'scheduled' ? 'Scheduling…' : 'Save and schedule'}
              </button>
            </>
          ) : (
            <>
              {v.status === 'scheduled' ? (
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={busy}
                  onClick={() => save('draft')}
                >
                  {saving === 'draft' ? 'Saving…' : 'Move back to draft'}
                </button>
              ) : null}
              <button type="submit" className="btn btn-primary" disabled={busy}>
                {saving === 'save' ? 'Saving…' : 'Save changes'}
              </button>
            </>
          )}
        </div>
      </div>
    </form>
  )
}
