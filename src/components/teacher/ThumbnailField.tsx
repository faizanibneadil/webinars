'use client'

import React, { useId, useRef, useState } from 'react'

import { useServerActions } from '@/components/actions/ServerActionsProvider'
import { unwrap } from '@/lib/actionResult'

export type Thumb = { id: number; url?: string | null } | null

const MAX_MB = 5

/** Pick an image, upload it to media right away (public), and keep its id. */
export function ThumbnailField({
  value,
  onChange,
  alt,
}: {
  value: Thumb
  onChange: (t: Thumb) => void
  alt: string
}) {
  const id = useId()
  const { media } = useServerActions()
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function pick(file?: File) {
    if (!file) return
    setError(null)
    if (!file.type.startsWith('image/')) return setError('Please choose an image file.')
    if (file.size > MAX_MB * 1024 * 1024) return setError(`Image must be under ${MAX_MB} MB.`)
    setBusy(true)
    try {
      const form = new FormData()
      form.append('file', file)
      form.append('alt', alt || file.name)
      const doc = await unwrap(media.uploadImage(form))
      onChange({ id: doc.id, url: doc.url })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.')
    } finally {
      setBusy(false)
      if (input.current) input.current.value = ''
    }
  }

  return (
    <div className="field">
      <label htmlFor={id}>Thumbnail</label>
      <div className="thumb-field">
        {value?.url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img className="preview" src={value.url} alt="" />
        ) : (
          <div className="preview">{busy ? 'Uploading…' : 'No image'}</div>
        )}
        <div className="thumb-field-side">
          <div className="inline-actions">
            <input
              ref={input}
              id={id}
              type="file"
              tabIndex={-1}
              accept="image/*"
              className="visually-hidden"
              onChange={(e) => pick(e.target.files?.[0])}
            />
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={busy}
              onClick={() => input.current?.click()}
            >
              {busy ? 'Uploading…' : value ? 'Change image' : 'Upload image'}
            </button>
            {value ? (
              <button type="button" className="btn btn-quiet btn-sm" onClick={() => onChange(null)}>
                Remove
              </button>
            ) : null}
          </div>
          <span className="hint">JPG, PNG or WebP, up to {MAX_MB} MB. Shown in class lists.</span>
        </div>
      </div>

      {error ? <span className="field-error">{error}</span> : null}
    </div>
  )
}
