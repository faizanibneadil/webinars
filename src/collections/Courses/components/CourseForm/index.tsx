'use client'

import { useRouter } from 'next/navigation'
import React, { useState } from 'react'

import { useServerActions } from '@/providers/ServerActions'
import { ApiError, unwrap } from '@/utilities/unwrap'

import { AccessChoices, type AccessMode } from '@/components/AccessChoices'
import { DeleteCourseButton } from './DeleteCourseButton'
import { PeoplePicker, type PickedPerson } from '@/components/PeoplePicker'
import { ThumbnailField, type Thumb } from '@/components/ThumbnailField'
import { scrollIntoView } from '@/utilities/scrollIntoView'
import { useFocusFirstError } from '@/utilities/useFocusFirstError'

export type CourseFormValues = {
  id?: number
  title: string
  description: string
  thumbnail: Thumb
  accessMode: Exclude<AccessMode, 'course'>
  selectedStudents: PickedPerson[]
  coHosts: PickedPerson[]
}

export function CourseForm({
  initial,
  teacherId,
  canDelete = false,
}: {
  initial: CourseFormValues
  teacherId: number | null
  /** Show the danger zone with "Delete course" (edit page, course owner or admin) */
  canDelete?: boolean
}) {
  const router = useRouter()
  const { courses } = useServerActions()
  const isEdit = Boolean(initial.id)
  const [v, setV] = useState(initial)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const formRef = useFocusFirstError(errors)
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const set = <K extends keyof CourseFormValues>(key: K, value: CourseFormValues[K]) =>
    setV((prev) => ({ ...prev, [key]: value }))

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const errs: Record<string, string> = {}
    if (!v.title.trim()) errs.title = 'Give the course a title.'
    if (v.accessMode === 'selected' && !v.selectedStudents.length) {
      errs.selectedStudents = 'Pick at least one student, or choose another option.'
    }
    setErrors(errs)
    setFormError(null)
    if (Object.keys(errs).length) return
    setSaving(true)
    try {
      const saved = await unwrap(
        courses.save(isEdit ? v.id! : null, {
          title: v.title.trim(),
          description: v.description.trim() || null,
          thumbnail: v.thumbnail?.id ?? null,
          accessMode: v.accessMode,
          selectedStudents: v.selectedStudents.map((p) => p.id),
          coHosts: v.coHosts.map((p) => p.id),
        }),
      )
      router.push(`/teacher/courses/${saved.id}`)
      router.refresh()
    } catch (err) {
      if (err instanceof ApiError) {
        setErrors(err.fields)
        setFormError(
          Object.keys(err.fields).length ? 'Please fix the highlighted fields.' : err.message,
        )
      } else setFormError('Could not save. Please try again.')
      setSaving(false)
    }
  }

  return (
    <form ref={formRef} className="settings-form" noValidate onSubmit={submit}>
      <div className="settings-grid">
        <div className="settings-main">
          <section className="panel settings-panel" aria-labelledby="c-about">
            <h2 id="c-about">About the course</h2>
            <div className="field">
              <label htmlFor="c-title">Title</label>
              <input
                id="c-title"
                className="input"
                value={v.title}
                maxLength={200}
                aria-invalid={errors.title ? true : undefined}
                onChange={(e) => set('title', e.target.value)}
              />
              {errors.title ? <span className="field-error">{errors.title}</span> : null}
            </div>
            <div className="field">
              <label htmlFor="c-desc">Description</label>
              <textarea
                id="c-desc"
                className="input"
                value={v.description}
                maxLength={5000}
                placeholder="What does this course cover?"
                onChange={(e) => set('description', e.target.value)}
              />
            </div>
            <ThumbnailField
              value={v.thumbnail}
              onChange={(t) => set('thumbnail', t)}
              alt={v.title}
            />
          </section>

          {isEdit && canDelete && v.id ? (
            <section className="panel settings-panel danger-zone" aria-labelledby="c-danger">
              <div>
                <h2 id="c-danger">Delete this course</h2>
                <p className="hint">
                  A course can only be deleted when it has no classes. It moves to the trash; only
                  an admin can bring it back.
                </p>
              </div>
              <DeleteCourseButton id={v.id} />
            </section>
          ) : null}
        </div>

        <div className="settings-side">
          <section className="panel settings-panel" aria-labelledby="c-access">
            <h2 id="c-access">Access and teachers</h2>
            <AccessChoices
              name="c-access"
              value={v.accessMode}
              withCourse={false}
              onChange={(m) => set('accessMode', m as CourseFormValues['accessMode'])}
              error={errors.accessMode}
            />
            <p className="hint">
              Classes in this course set to &ldquo;Same as the course&rdquo; follow this setting.
            </p>
            {v.accessMode === 'selected' ? (
              <PeoplePicker
                label="Students in this course"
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
              hint="Other approved teachers who can manage this course and all its classes."
              kind="teacher"
              value={v.coHosts}
              exclude={teacherId ? [teacherId] : []}
              onChange={(p) => set('coHosts', p)}
              error={errors.coHosts}
            />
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
          {isEdit
            ? 'Changes apply to the course page right away.'
            : 'Add classes once it is created.'}
        </p>
        <div className="form-bar-actions">
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? 'Saving…' : isEdit ? 'Save changes' : 'Create course'}
          </button>
        </div>
      </div>
    </form>
  )
}
