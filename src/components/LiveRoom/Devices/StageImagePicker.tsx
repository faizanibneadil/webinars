'use client'

import { ImageIcon } from 'lucide-react'
import React, { useRef, useState } from 'react'

import { useServerActions } from '@/providers/ServerActions'
import { unwrap } from '@/utilities/unwrap'

import { panelStyles } from '../panelStyles'

const MAX_MB = 5

export type StageImagePickerProps = {
  roomId: number
  /** What the stage shows now while camera and screen are off */
  url: string | null
  /** Show this image on everyone's stage */
  onChange: (url: string | null) => void
}

/**
 * Teachers: the picture an empty stage shows (camera and screen off). It is saved on the
 * class, so it is still there after a reload or in the next class; "Use class thumbnail"
 * goes back to the default.
 */
export function StageImagePicker({ roomId, url, onChange }: StageImagePickerProps) {
  const input = useRef<HTMLInputElement>(null)
  const { media, live } = useServerActions()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const save = async (fn: () => Promise<number | null>) => {
    setError(null)
    setBusy(true)
    try {
      const mediaId = await fn()
      const res = await unwrap(live.setStageImage(roomId, mediaId))
      onChange(res.url)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not change the image.')
    } finally {
      setBusy(false)
      if (input.current) input.current.value = ''
    }
  }

  const pick = (file?: File) => {
    if (!file) return
    if (!file.type.startsWith('image/')) return setError('Please choose an image file.')
    if (file.size > MAX_MB * 1024 * 1024) return setError(`Image must be under ${MAX_MB} MB.`)
    void save(async () => {
      const form = new FormData()
      form.append('file', file)
      form.append('alt', 'Stage image')
      return (await unwrap(media.uploadImage(form))).id
    })
  }

  return (
    <section className={`${panelStyles.section} border-t border-border pt-4`}>
      <h3 className={panelStyles.sectionTitle}>Stage image</h3>
      <p className={panelStyles.note}>Shown on the stage while your camera and screen are off.</p>
      <div className="grid aspect-video w-full place-items-center overflow-hidden rounded-lg bg-board-2 text-chalk-muted">
        {url ? (
          // eslint-disable-next-line @next/next/no-img-element -- a preview of any upload
          <img src={url} alt="Current stage image" className="size-full object-contain" />
        ) : (
          <ImageIcon aria-label="No stage image" className="size-8" />
        )}
      </div>
      <input
        ref={input}
        aria-label="Choose a stage image"
        type="file"
        accept="image/*"
        tabIndex={-1}
        className="sr-only"
        onChange={(e) => pick(e.target.files?.[0])}
      />
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={panelStyles.btnAccent}
          disabled={busy}
          onClick={() => input.current?.click()}
        >
          {busy ? 'Saving…' : 'Choose image'}
        </button>
        <button
          type="button"
          className={panelStyles.btn}
          disabled={busy}
          onClick={() => void save(async () => null)}
        >
          Use class thumbnail
        </button>
      </div>
      {error ? <p className={panelStyles.error}>{error}</p> : null}
    </section>
  )
}
