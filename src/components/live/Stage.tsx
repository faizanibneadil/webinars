'use client'

import React, { useEffect, useRef } from 'react'

import { IconMicOff } from './icons'
import { initials, type Person } from './people'

/** Plays one MediaStreamTrack. Re-binds only when the track itself changes. */
function TrackVideo({
  track,
  mirror,
  fit,
}: {
  track: MediaStreamTrack
  mirror?: boolean
  fit?: 'cover' | 'contain'
}) {
  const ref = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.srcObject = new MediaStream([track])
    el.play().catch((): undefined => undefined)
    return () => {
      el.srcObject = null
    }
  }, [track])
  return (
    <video
      ref={ref}
      autoPlay
      playsInline
      muted
      className={`rtile-video${mirror ? ' is-mirror' : ''}${fit === 'contain' ? ' is-contain' : ''}`}
    />
  )
}

function Tile({ person, speaking, small }: { person: Person; speaking: boolean; small?: boolean }) {
  return (
    <figure
      className={`rtile${speaking && person.audio ? ' is-speaking' : ''}${small ? ' is-small' : ''}`}
    >
      {person.videoTrack ? (
        <TrackVideo track={person.videoTrack} mirror={person.isSelf} />
      ) : (
        <div className="rtile-avatar" aria-hidden>
          <span>{initials(person.name)}</span>
        </div>
      )}
      <figcaption className="rtile-name">
        {!person.audio ? <IconMicOff width={16} height={16} aria-label="Muted" /> : null}
        <span>
          {person.name}
          {person.isSelf ? ' (you)' : ''}
        </span>
        {person.presenter ? <span className="rtile-role">Teacher</span> : null}
      </figcaption>
    </figure>
  )
}

/** Mounts the whiteboard plugin's element (one iframe for the whole meeting). */
function BoardView({ element }: { element: HTMLElement }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const host = ref.current
    if (!host) return
    host.appendChild(element)
    return () => {
      if (element.parentNode === host) host.removeChild(element)
    }
  }, [element])
  return <div ref={ref} className="stage-board" />
}

/** Columns and rows for n tiles; the CSS sizes tiles to fill the stage. */
const gridVars = (n: number): React.CSSProperties => {
  const cols = n <= 1 ? 1 : n <= 4 ? 2 : 3
  const rows = Math.ceil(n / cols)
  return { '--cols': cols, '--rows': rows, '--n': n } as React.CSSProperties
}

/**
 * The stage: whiteboard or shared screen big with people in a strip, otherwise a grid of
 * everyone on stage.
 */
export function Stage({
  people,
  speaker,
  board,
  presenter,
}: {
  people: Person[]
  speaker: string | null
  board?: HTMLElement
  presenter: boolean
}) {
  const sharer = people.find((p) => p.screen && p.screenTrack)

  if (!people.length && !board) {
    return (
      <div className="stage-empty">
        <h2>
          {presenter ? 'Turn on your camera or share your screen' : 'Waiting for the teacher'}
        </h2>
        <p>
          {presenter
            ? 'Students see whoever is on stage here.'
            : 'The teacher appears here as soon as they are on stage.'}
        </p>
      </div>
    )
  }

  if (board || sharer) {
    return (
      <div className="stage-focus">
        <div className="stage-focus-main">
          {board ? (
            <BoardView element={board} />
          ) : (
            <div className="stage-screen">
              <TrackVideo track={sharer!.screenTrack!} fit="contain" />
              <p className="rtile-name">
                <span>
                  {sharer!.isSelf ? 'You are sharing your screen' : `${sharer!.name} is sharing`}
                </span>
              </p>
            </div>
          )}
        </div>
        {people.length ? (
          <div className="stage-strip">
            {people.map((p) => (
              <Tile key={p.peerId} person={p} speaking={speaker === p.peerId} small />
            ))}
          </div>
        ) : null}
      </div>
    )
  }

  return (
    <div className="stage-grid" style={gridVars(people.length)}>
      {people.map((p) => (
        <Tile key={p.peerId} person={p} speaking={speaker === p.peerId} />
      ))}
    </div>
  )
}
