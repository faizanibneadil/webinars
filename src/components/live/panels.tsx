'use client'

import React, { useEffect, useRef, useState } from 'react'

import { IconHand } from '@/components/ui/icons'

import { IconCam, IconFile, IconMic, IconMicOff, IconSend } from './icons'
import { initials, type Person } from './people'
import type { StageAllowance } from './types'
import type { Meeting } from './useMeeting'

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

type Who = { userId: string; peerId: string; name: string }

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
  requests,
  busy,
  onAllow,
  onDecline,
}: {
  requests: { userId: string; peerId: string; displayName: string }[]
  busy: string | null
  onAllow: (who: Who, a: StageAllowance) => void
  onDecline: (userId: string) => void
}) {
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

export function PeoplePanel({
  people,
  presenter,
  allowances,
  busy,
  onAllow,
  onDecline,
  onRemoveFromStage,
  onMute,
  onStopCam,
  onRemoveFromClass,
}: {
  people: Person[]
  presenter: boolean
  allowances: Record<string, StageAllowance>
  busy: string | null
  onAllow: (who: Who, a: StageAllowance) => void
  onDecline: (userId: string) => void
  onRemoveFromStage: (p: Person) => void
  onMute: (p: Person) => void
  onStopCam: (p: Person) => void
  onRemoveFromClass?: (p: Person) => void
}) {
  // "Remove" asks once more before it acts (a second tap within 5 s)
  const [confirming, setConfirming] = useState<string | null>(null)
  useEffect(() => {
    if (!confirming) return
    const t = window.setTimeout(() => setConfirming(null), 5000)
    return () => window.clearTimeout(t)
  }, [confirming])
  const teachers = people.filter((p) => p.presenter)
  const onStage = people.filter((p) => !p.presenter && p.onStage)
  const hands = people.filter(
    (p) => !p.presenter && !p.onStage && p.stage === 'REQUESTED_TO_JOIN_STAGE',
  )
  const watching = people.filter(
    (p) => !p.presenter && !p.onStage && p.stage !== 'REQUESTED_TO_JOIN_STAGE',
  )

  const row = (p: Person, extra?: React.ReactNode) => (
    <li key={p.peerId} className="person">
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
        {presenter && onRemoveFromClass && !p.presenter && !p.isSelf ? (
          <button
            type="button"
            className={`room-btn room-btn-danger person-remove${
              confirming === p.peerId ? ' is-confirm' : ''
            }`}
            disabled={busy === `remove-${p.peerId}`}
            aria-label={
              confirming === p.peerId ? `Confirm: remove ${p.name}` : `Remove ${p.name} from class`
            }
            onClick={() => {
              if (confirming !== p.peerId) return setConfirming(p.peerId)
              setConfirming(null)
              onRemoveFromClass(p)
            }}
          >
            {confirming === p.peerId ? 'Sure?' : 'Remove'}
          </button>
        ) : null}
      </div>
      {extra}
    </li>
  )

  return (
    <div className="people">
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
          <ul className="people-list">{watching.map((p) => row(p))}</ul>
        ) : (
          <p className="people-note">No one else yet.</p>
        )}
      </section>
    </div>
  )
}

type ChatMessage = {
  id: string
  type: string
  link?: string
  name?: string
  displayName?: string
  userId?: string
  message?: string
  time?: Date | string
}

const timeOf = (t?: Date | string) => {
  if (!t) return ''
  const d = new Date(t)
  return Number.isNaN(d.getTime())
    ? ''
    : d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
}

export function ChatPanel({ meeting, selfUserId }: { meeting: Meeting; selfUserId: string }) {
  const messages = (meeting.chat?.messages ?? []) as unknown as ChatMessage[]
  const [text, setText] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [sending, setSending] = useState(false)
  const listRef = useRef<HTMLOListElement>(null)

  useEffect(() => {
    const el = listRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages.length])

  const send = async (e: React.FormEvent) => {
    e.preventDefault()
    const body = text.trim()
    if (!body || sending) return
    setSending(true)
    setError(null)
    try {
      await meeting.chat.sendTextMessage(body)
      setText('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Message not sent. Try again.')
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="chat">
      {messages.length ? (
        <ol className="chat-list" ref={listRef}>
          {messages.map((m) => {
            const mine = m.userId === selfUserId
            return (
              <li key={m.id} className={`chat-msg${mine ? ' is-mine' : ''}`}>
                <p className="chat-meta">
                  <strong>{mine ? 'You' : m.displayName || 'Someone'}</strong> {timeOf(m.time)}
                </p>
                <p className="chat-text">
                  {m.type === 'text' ? (
                    m.message
                  ) : m.link && /^https:\/\//.test(m.link) ? (
                    <a
                      className="chat-file"
                      href={m.link}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <IconFile width={16} height={16} />
                      {m.type === 'image' ? 'Open image' : m.name || 'Open file'}
                    </a>
                  ) : (
                    'Shared a file'
                  )}
                </p>
              </li>
            )
          })}
        </ol>
      ) : (
        <div className="panel-empty">
          <p>No messages yet. Say hello to the class.</p>
        </div>
      )}
      <form className="chat-form" onSubmit={send}>
        <label className="sr-only" htmlFor="chat-input">
          Message
        </label>
        <input
          id="chat-input"
          className="room-input"
          value={text}
          maxLength={1000}
          placeholder="Message the class"
          autoComplete="off"
          onChange={(e) => setText(e.target.value)}
        />
        <button
          type="submit"
          className="room-icon-btn is-accent"
          aria-label="Send"
          disabled={sending || !text.trim()}
        >
          <IconSend />
        </button>
      </form>
      {error ? <p className="chat-error">{error}</p> : null}
    </div>
  )
}

type Device = { deviceId: string; label: string; kind: string }

export function DevicesPanel({ meeting, canProduce }: { meeting: Meeting; canProduce: boolean }) {
  const [lists, setLists] = useState<{ audio: Device[]; video: Device[]; speaker: Device[] }>({
    audio: [],
    video: [],
    speaker: [],
  })
  const [current, setCurrent] = useState<{ audio?: string; video?: string; speaker?: string }>({})
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    const self = meeting.self
    Promise.all([
      self.getAudioDevices().catch((): never[] => []),
      self.getVideoDevices().catch((): never[] => []),
      self.getSpeakerDevices().catch((): never[] => []),
    ]).then(([audio, video, speaker]) => {
      if (!alive) return
      setLists({ audio, video, speaker } as unknown as typeof lists)
      try {
        const cur = self.getCurrentDevices()
        setCurrent({
          audio: cur.audio?.deviceId,
          video: cur.video?.deviceId,
          speaker: cur.speaker?.deviceId,
        })
      } catch {
        /* no devices yet */
      }
    })
    return () => {
      alive = false
    }
  }, [meeting])

  const pick = async (kind: 'audio' | 'video' | 'speaker', id: string) => {
    const device = lists[kind].find((d) => d.deviceId === id)
    if (!device) return
    setError(null)
    try {
      await meeting.self.setDevice(device as unknown as MediaDeviceInfo)
      setCurrent((c) => ({ ...c, [kind]: id }))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not switch device.')
    }
  }

  const select = (kind: 'audio' | 'video' | 'speaker', label: string) => (
    <label className="device-field">
      <span>{label}</span>
      <select
        className="room-select"
        value={current[kind] ?? ''}
        onChange={(e) => pick(kind, e.target.value)}
        disabled={!lists[kind].length}
      >
        {!lists[kind].length ? <option value="">None found</option> : null}
        {lists[kind].map((d, i) => (
          <option key={d.deviceId || i} value={d.deviceId}>
            {d.label || `${label} ${i + 1}`}
          </option>
        ))}
      </select>
    </label>
  )

  return (
    <div className="devices">
      {canProduce ? select('audio', 'Microphone') : null}
      {canProduce ? select('video', 'Camera') : null}
      {select('speaker', 'Speaker')}
      {!canProduce ? (
        <p className="people-note">
          Your mic and camera stay off while you watch. Raise your hand to ask to speak.
        </p>
      ) : null}
      {error ? <p className="chat-error">{error}</p> : null}
    </div>
  )
}
