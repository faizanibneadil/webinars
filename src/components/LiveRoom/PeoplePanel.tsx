'use client'

import React, { memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'

import { IconHand } from '@/components/ui/icons'

import { IconCam, IconMic, IconMicOff } from './icons'
import { initials, type Person } from './people'
import type { StageAllowance } from './types'
import { useHands, useMeetingObject, useRoster } from './useMeeting'

type Choice = 'audio' | 'video' | 'both'
const toAllowance = (c: Choice): StageAllowance => ({
  audio: c !== 'video',
  video: c !== 'audio',
})
const fromAllowance = (a?: StageAllowance): Choice =>
  !a ? 'audio' : a.audio && a.video ? 'both' : a.video ? 'video' : 'audio'

const choiceLabels: Record<Choice, string> = {
  audio: 'Mic only',
  video: 'Camera only',
  both: 'Mic and camera',
}

export type Who = { userId: string; peerId: string; name: string }

/** Allow a raised hand with mic, camera or both, or decline it. */
function AllowControls({
  who,
  busy,
  onAllow,
  onDecline,
}: {
  who: Who
  busy: boolean
  onAllow: (who: Who, a: StageAllowance) => void
  onDecline: (userId: string) => void
}) {
  const [choice, setChoice] = useState<Choice>('audio')
  return (
    <div className="allow-row">
      <label className="sr-only" htmlFor={`allow-${who.userId}`}>
        What {who.name} may use
      </label>
      <select
        id={`allow-${who.userId}`}
        className="room-select"
        value={choice}
        onChange={(e) => setChoice(e.target.value as Choice)}
      >
        {(Object.keys(choiceLabels) as Choice[]).map((c) => (
          <option key={c} value={c}>
            {choiceLabels[c]}
          </option>
        ))}
      </select>
      <button
        type="button"
        className="room-btn room-btn-accent"
        disabled={busy}
        onClick={() => onAllow(who, toAllowance(choice))}
      >
        Allow
      </button>
      <button
        type="button"
        className="room-btn"
        disabled={busy}
        onClick={() => onDecline(who.userId)}
      >
        Decline
      </button>
    </div>
  )
}

export function RequestsPanel({
  busy,
  onAllow,
  onDecline,
}: {
  busy: string | null
  onAllow: (who: Who, a: StageAllowance) => void
  onDecline: (userId: string) => void
}) {
  const meeting = useMeetingObject()
  const requests = useHands(meeting)
  if (!requests.length) {
    return (
      <div className="panel-empty">
        <IconHand width={28} height={28} />
        <p>No raised hands. When a student raises their hand, it shows up here.</p>
      </div>
    )
  }
  return (
    <ul className="people-list">
      {requests.map((r) => (
        <li key={r.userId} className="person is-request">
          <div className="person-line">
            <span className="person-avatar" aria-hidden>
              {initials(r.displayName)}
            </span>
            <span className="person-name">{r.displayName}</span>
            <IconHand width={18} height={18} aria-label="Hand raised" className="person-hand" />
          </div>
          <AllowControls
            who={{ userId: r.userId, peerId: r.peerId, name: r.displayName }}
            busy={busy === `allow-${r.userId}`}
            onAllow={onAllow}
            onDecline={onDecline}
          />
        </li>
      ))}
    </ul>
  )
}

type RowProps = {
  p: Person
  /** Presenter view: show the Remove button */
  canRemove: boolean
  confirming: boolean
  removing: boolean
  onRemove: (p: Person) => void
  children?: React.ReactNode
}

/** One person. Memoised: a row re-renders only when its person or its own state changes. */
const PersonRow = memo(function PersonRow({
  p,
  canRemove,
  confirming,
  removing,
  onRemove,
  children,
}: RowProps) {
  return (
    <li className="person">
      <div className="person-line">
        <span className="person-avatar" aria-hidden>
          {initials(p.name)}
        </span>
        <span className="person-name">
          {p.name}
          {p.isSelf ? ' (you)' : ''}
        </span>
        {p.stage === 'REQUESTED_TO_JOIN_STAGE' ? (
          <IconHand width={18} height={18} aria-label="Hand raised" className="person-hand" />
        ) : null}
        {p.onStage ? (
          <span className="person-media">
            {p.audio ? (
              <IconMic width={18} height={18} aria-label="Mic on" />
            ) : (
              <IconMicOff width={18} height={18} aria-label="Mic off" />
            )}
            {p.video ? <IconCam width={18} height={18} aria-label="Camera on" /> : null}
          </span>
        ) : null}
        {canRemove ? (
          <button
            type="button"
            className={`room-btn room-btn-danger person-remove${confirming ? ' is-confirm' : ''}`}
            disabled={removing}
            aria-label={confirming ? `Confirm: remove ${p.name}` : `Remove ${p.name} from class`}
            onClick={() => onRemove(p)}
          >
            {confirming ? 'Sure?' : 'Remove'}
          </button>
        ) : null}
      </div>
      {children}
    </li>
  )
})

/** Rows drawn above and below the visible part of a long list. */
const OVERSCAN = 8

/**
 * A long list drawn in a window: only the rows in view (plus a few) are in the DOM. Rows have
 * one fixed height (measured from the first row); the list keeps its full height with padding,
 * so the panel's scrollbar stays right. No dependency: it listens to the panel's own scroll.
 */
function WindowedList({
  items,
  render,
}: {
  items: Person[]
  render: (p: Person) => React.ReactNode
}) {
  const ref = useRef<HTMLUListElement>(null)
  const [rowH, setRowH] = useState(0)
  const [range, setRange] = useState({ from: 0, to: 40 })
  const updateRef = useRef<() => void>(() => undefined)

  // Measure one row (row height + the list's gap)
  useLayoutEffect(() => {
    const ul = ref.current
    if (!ul || rowH) return
    const rows = ul.children
    if (rows.length >= 2) {
      const a = rows[0] as HTMLElement
      const b = rows[1] as HTMLElement
      const h = b.offsetTop - a.offsetTop
      if (h > 0) setRowH(h)
    }
  }, [items.length, rowH])

  useEffect(() => {
    const ul = ref.current
    if (!ul || !rowH) return
    let scroller: HTMLElement | null = ul.parentElement
    while (scroller && !/(auto|scroll)/.test(getComputedStyle(scroller).overflowY))
      scroller = scroller.parentElement
    const box = scroller ?? document.documentElement
    let frame = 0
    const update = () => {
      frame = 0
      const top = ul.getBoundingClientRect().top - box.getBoundingClientRect().top
      const first = Math.floor(Math.max(0, -top) / rowH)
      const visible = Math.ceil(box.clientHeight / rowH)
      const from = Math.max(0, first - OVERSCAN)
      const to = first + visible + OVERSCAN
      setRange((r) => (r.from === from && r.to === to ? r : { from, to }))
    }
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update)
    }
    updateRef.current = onScroll
    update()
    box.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => {
      box.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
      if (frame) cancelAnimationFrame(frame)
      updateRef.current = () => undefined
    }
  }, [rowH])

  // The list moves when the sections above it grow or shrink: recompute the window
  useLayoutEffect(() => updateRef.current(), [items])

  // Until a row is measured, draw the first rows only
  const from = rowH ? Math.min(range.from, items.length) : 0
  const to = rowH ? Math.min(range.to, items.length) : Math.min(items.length, 40)
  const style = rowH
    ? { paddingTop: from * rowH, paddingBottom: Math.max(0, (items.length - to) * rowH) }
    : undefined
  return (
    <ul className="people-list" ref={ref} style={style}>
      {items.slice(from, to).map(render)}
    </ul>
  )
}

/**
 * Everyone in the class: teachers, raised hands, on stage, watching (each sorted by name).
 * Reads the roster only while it is mounted (the panel is open); long lists are windowed.
 */
export function PeoplePanel({
  presenter,
  waiting,
  allowances,
  busy,
  onAllow,
  onDecline,
  onRemoveFromStage,
  onMute,
  onStopCam,
  onRemoveFromClass,
}: {
  presenter: boolean
  /** Teachers: the "Waiting to join" section, shown first */
  waiting?: React.ReactNode
  allowances: Record<string, StageAllowance>
  busy: string | null
  onAllow: (who: Who, a: StageAllowance) => void
  onDecline: (userId: string) => void
  onRemoveFromStage: (p: Person) => void
  onMute: (p: Person) => void
  onStopCam: (p: Person) => void
  onRemoveFromClass?: (p: Person) => void
}) {
  const meeting = useMeetingObject()
  const people = useRoster(meeting)
  // "Remove" asks once more before it acts (a second tap within 5 s)
  const [confirming, setConfirming] = useState<string | null>(null)
  useEffect(() => {
    if (!confirming) return
    const t = window.setTimeout(() => setConfirming(null), 5000)
    return () => window.clearTimeout(t)
  }, [confirming])

  // A stable handler, so memoised rows don't re-render when the panel does
  const removeRef = useRef(onRemoveFromClass)
  const confirmingRef = useRef(confirming)
  useEffect(() => {
    removeRef.current = onRemoveFromClass
    confirmingRef.current = confirming
  })
  const onRemove = useCallback((p: Person) => {
    if (confirmingRef.current !== p.peerId) return setConfirming(p.peerId)
    setConfirming(null)
    removeRef.current?.(p)
  }, [])

  const teachers: Person[] = []
  const onStage: Person[] = []
  const hands: Person[] = []
  const watching: Person[] = []
  for (const p of people) {
    if (p.presenter) teachers.push(p)
    else if (p.onStage) onStage.push(p)
    else if (p.stage === 'REQUESTED_TO_JOIN_STAGE') hands.push(p)
    else watching.push(p)
  }

  const row = (p: Person, extra?: React.ReactNode) => (
    <PersonRow
      key={p.userId}
      p={p}
      canRemove={presenter && Boolean(onRemoveFromClass) && !p.presenter && !p.isSelf}
      confirming={confirming === p.peerId}
      removing={busy === `remove-${p.peerId}`}
      onRemove={onRemove}
    >
      {extra}
    </PersonRow>
  )

  return (
    <div className="people">
      {waiting}
      <section>
        <h3>Teachers</h3>
        <ul className="people-list">{teachers.map((p) => row(p))}</ul>
      </section>
      {hands.length ? (
        <section>
          <h3>Raised hands</h3>
          <ul className="people-list">
            {hands.map((p) =>
              row(
                p,
                presenter ? (
                  <AllowControls
                    who={p}
                    busy={busy === `allow-${p.userId}`}
                    onAllow={onAllow}
                    onDecline={onDecline}
                  />
                ) : null,
              ),
            )}
          </ul>
        </section>
      ) : null}
      <section>
        <h3>On stage</h3>
        {onStage.length ? (
          <ul className="people-list">
            {onStage.map((p) =>
              row(
                p,
                presenter && !p.isSelf ? (
                  <div className="allow-row">
                    <label className="sr-only" htmlFor={`stage-${p.userId}`}>
                      What {p.name} may use
                    </label>
                    <select
                      id={`stage-${p.userId}`}
                      className="room-select"
                      value={fromAllowance(allowances[p.userId])}
                      disabled={busy === `allow-${p.userId}`}
                      onChange={(e) => onAllow(p, toAllowance(e.target.value as Choice))}
                    >
                      {(Object.keys(choiceLabels) as Choice[]).map((c) => (
                        <option key={c} value={c}>
                          {choiceLabels[c]}
                        </option>
                      ))}
                    </select>
                    {p.audio ? (
                      <button type="button" className="room-btn" onClick={() => onMute(p)}>
                        Mute
                      </button>
                    ) : null}
                    {p.video ? (
                      <button type="button" className="room-btn" onClick={() => onStopCam(p)}>
                        Stop camera
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="room-btn"
                      disabled={busy === `stage-${p.userId}`}
                      onClick={() => onRemoveFromStage(p)}
                    >
                      Remove from stage
                    </button>
                  </div>
                ) : null,
              ),
            )}
          </ul>
        ) : (
          <p className="people-note">No students on stage.</p>
        )}
      </section>
      <section>
        <h3>Watching ({watching.length})</h3>
        {watching.length ? (
          <WindowedList items={watching} render={(p) => row(p)} />
        ) : (
          <p className="people-note">No one else yet.</p>
        )}
      </section>
    </div>
  )
}
