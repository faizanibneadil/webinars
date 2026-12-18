'use client'

import React, { memo, useEffect, useMemo, useRef, useState } from 'react'

import { IconMicOff } from './icons'
import { lockBoardFrame } from './joinFlow'
import { initials, type Person } from './people'
import { isPresenterPreset } from './types'
import {
  type Meeting,
  useActiveIds,
  useBoard,
  useIsSpeaking,
  useMediaQuery,
  useMeetingObject,
  useStagePeople,
} from './useMeeting'

/** Most tiles on the stage at once (matches the presets' max_video_streams). */
export const STAGE_CAP_DESKTOP = 9
export const STAGE_CAP_MOBILE = 4

type VideoTarget = {
  registerVideoElement: (el: HTMLVideoElement, isPreview?: boolean) => void
  deregisterVideoElement: (el?: HTMLVideoElement, isPreview?: boolean) => void
  registerScreenshareVideoElement: (el: HTMLVideoElement) => void
  deregisterScreenshareVideoElement: (el: HTMLVideoElement) => void
}

const targetOf = (meeting: Meeting, p: Person) =>
  (p.isSelf ? meeting.self : p.remote) as unknown as VideoTarget | null

/**
 * A participant's camera. The SDK binds the element (registerVideoElement) and keeps it
 * playing across track changes and reconnects. The element stays mounted while the tile
 * lives; with the camera off it is hidden, not removed.
 */
function TileVideo({ person }: { person: Person }) {
  const meeting = useMeetingObject()
  const ref = useRef<HTMLVideoElement>(null)
  const target = targetOf(meeting, person)
  useEffect(() => {
    const el = ref.current
    if (!el || !target?.registerVideoElement) return
    // Self: a local preview (not added to picture-in-picture)
    target.registerVideoElement(el, person.isSelf || undefined)
    return () => {
      try {
        target.deregisterVideoElement(el, person.isSelf || undefined)
      } catch {
        /* participant already gone */
      }
    }
  }, [target, person.isSelf])
  return (
    <video
      ref={ref}
      autoPlay
      playsInline
      muted
      hidden={!person.video}
      className={`rtile-video${person.isSelf ? ' is-mirror' : ''}`}
    />
  )
}

/** The speaking ring: the only part of a tile that re-renders on activeSpeaker. */
function SpeakingRing({ peerId, audio }: { peerId: string; audio: boolean }) {
  const meeting = useMeetingObject()
  const speaking = useIsSpeaking(meeting, peerId)
  return <span className={`rtile-ring${speaking && audio ? ' is-speaking' : ''}`} aria-hidden />
}

const Tile = memo(function Tile({ person, small }: { person: Person; small?: boolean }) {
  return (
    <figure className={`rtile${small ? ' is-small' : ''}`}>
      <TileVideo person={person} />
      {!person.video ? (
        <div className="rtile-avatar" aria-hidden>
          <span>{initials(person.name)}</span>
        </div>
      ) : null}
      <figcaption className="rtile-name">
        {!person.audio ? <IconMicOff width={16} height={16} aria-label="Muted" /> : null}
        <span>
          {person.name}
          {person.isSelf ? ' (you)' : ''}
        </span>
        {person.presenter ? <span className="rtile-role">Teacher</span> : null}
      </figcaption>
      <SpeakingRing peerId={person.peerId} audio={person.audio} />
    </figure>
  )
})

/** The shared screen, bound with registerScreenshareVideoElement. Always mounted. */
function ScreenVideo({ sharer }: { sharer: Person | null }) {
  const meeting = useMeetingObject()
  const ref = useRef<HTMLVideoElement>(null)
  const target = sharer ? targetOf(meeting, sharer) : null
  useEffect(() => {
    const el = ref.current
    if (!el || !target?.registerScreenshareVideoElement) return
    target.registerScreenshareVideoElement(el)
    return () => {
      try {
        target.deregisterScreenshareVideoElement(el)
      } catch {
        /* participant already gone */
      }
      el.srcObject = null
    }
  }, [target])
  return <video ref={ref} autoPlay playsInline muted className="rtile-video is-contain" />
}

/** Swallow an input event that reached the view-only shield (it never reaches the frame). */
const block = (e: React.SyntheticEvent) => {
  e.preventDefault()
  e.stopPropagation()
}

/**
 * Hosts the whiteboard plugin's element (one iframe for the meeting). Mounted the first time
 * the board opens and then kept: closing the board hides it, so reopening is instant and the
 * board keeps its state.
 *
 * Students only watch the board: the plugin itself lets everyone edit (RealtimeKit presets do
 * not control whiteboard editing), so for them the frame is inert and a transparent shield on
 * top takes every pointer, touch, wheel and keyboard event. Teachers draw as usual.
 */
function BoardHost({
  element,
  hidden,
  readOnly,
}: {
  element: HTMLElement
  hidden: boolean
  readOnly: boolean
}) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const host = ref.current
    if (!host) return
    if (readOnly) lockBoardFrame(element)
    host.insertBefore(element, host.firstChild)
    return () => {
      if (element.parentNode === host) host.removeChild(element)
    }
  }, [element, readOnly])
  return (
    <div
      ref={ref}
      className={`stage-board${readOnly ? ' is-readonly' : ''}`}
      hidden={hidden}
      data-testid="stage-board"
    >
      {readOnly ? (
        <div
          className="stage-board-shield"
          data-testid="board-shield"
          aria-label="Whiteboard. Only your teacher can draw on it."
          role="img"
          onPointerDown={block}
          onClick={block}
          onDoubleClick={block}
          onContextMenu={block}
          onDragOver={block}
          onDrop={block}
        >
          <span className="stage-board-badge">View only</span>
        </div>
      ) : null}
    </div>
  )
}

/**
 * True when a student (not a teacher) opened the board, e.g. from the browser console: the
 * board then stays closed here and the lead teacher closes it for everyone (Room).
 */
export const openedByStudent = (meeting: Meeting, enabledBy: string) => {
  if (!enabledBy) return false
  if (enabledBy === meeting.self.id) return !isPresenterPreset(meeting.self.presetName)
  try {
    const p = meeting.participants.joined.get(enabledBy)
    return Boolean(p) && !isPresenterPreset(p!.presetName)
  } catch {
    return false
  }
}

/** Columns and rows for n tiles; the CSS sizes tiles to fill the stage. */
const gridVars = (n: number): React.CSSProperties => {
  const cols = n <= 1 ? 1 : n <= 4 ? 2 : 3
  const rows = Math.ceil(n / cols)
  return { '--cols': cols, '--rows': rows, '--n': n } as React.CSSProperties
}

/**
 * The stage. One stable list of tiles (keyed by userId) in one parent, laid out by CSS: a grid
 * of everyone on stage, or, while a screen is shared or the whiteboard is open, the content big
 * with the tiles in a strip. Switching layouts never remounts a tile or its <video>.
 * At most 9 tiles (4 on phones) with a "+N" tile; people in the SDK's `active` map (whose video
 * the SDK consumes) get the slots first.
 */
export const Stage = memo(function Stage({
  presenter,
  whiteboard,
}: {
  presenter: boolean
  whiteboard: boolean
}) {
  const meeting = useMeetingObject()
  const people = useStagePeople(meeting)
  const activeIds = useActiveIds(meeting)
  const board = useBoard(meeting, whiteboard)
  const boardOpen = board.active && !openedByStudent(meeting, board.enabledBy)
  const phone = useMediaQuery('(max-width: 720px)')
  const cap = phone ? STAGE_CAP_MOBILE : STAGE_CAP_DESKTOP

  // The board iframe is created once and kept after its first opening
  const [boardEl, setBoardEl] = useState<HTMLElement | null>(null)
  if (boardOpen && board.element && board.element !== boardEl) setBoardEl(board.element)

  const sharer = useMemo(() => people.find((p) => p.screen) ?? null, [people])
  const focus = boardOpen || Boolean(sharer)

  const { shown, more } = useMemo(() => {
    if (people.length <= cap) return { shown: people, more: 0 }
    const active = new Set(activeIds)
    // Teachers and you first, then whoever the SDK is streaming, then the rest
    const rank = (p: Person) => (p.presenter ? 0 : p.isSelf ? 1 : active.has(p.peerId) ? 2 : 3)
    const ranked = [...people].sort((a, b) => rank(a) - rank(b))
    const keep = new Set(ranked.slice(0, cap - 1).map((p) => p.userId))
    // Keep the stage order (teachers first, then by name) among the ones shown
    return { shown: people.filter((p) => keep.has(p.userId)), more: people.length - keep.size }
  }, [people, activeIds, cap])

  const count = shown.length + (more ? 1 : 0)

  return (
    <div className={`stage-root${focus ? ' stage-focus' : ''}`}>
      <div className="stage-focus-main" hidden={!focus}>
        {boardEl ? <BoardHost element={boardEl} hidden={!boardOpen} readOnly={!presenter} /> : null}
        <div className="stage-screen" hidden={boardOpen || !sharer}>
          <ScreenVideo sharer={sharer} />
          {sharer ? (
            <p className="rtile-name">
              <span>
                {sharer.isSelf ? 'You are sharing your screen' : `${sharer.name} is sharing`}
              </span>
            </p>
          ) : null}
        </div>
      </div>
      {!count && !focus ? (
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
      ) : null}
      <div
        className={focus ? 'stage-strip' : 'stage-grid'}
        style={focus ? undefined : gridVars(count)}
        hidden={!count}
      >
        {shown.map((p) => (
          <Tile key={p.userId} person={p} small={focus} />
        ))}
        {more ? (
          <figure className={`rtile rtile-more${focus ? ' is-small' : ''}`}>
            <span>+{more}</span>
            <figcaption className="sr-only">{more} more on stage</figcaption>
          </figure>
        ) : null}
      </div>
    </div>
  )
})
