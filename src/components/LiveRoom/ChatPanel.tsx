'use client'

import React, { memo, useEffect, useLayoutEffect, useRef, useState } from 'react'

import { IconFile, IconSend } from './icons'
import { type ChatMessage, useChat, useMeetingObject } from './useMeeting'

const timeOf = (t?: Date | string) => {
  if (!t) return ''
  const d = new Date(t)
  return Number.isNaN(d.getTime())
    ? ''
    : d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
}

/** Closer than this to the bottom counts as "at the bottom" (follow new messages). */
const STICK_PX = 80

const Message = memo(function Message({ m, mine }: { m: ChatMessage; mine: boolean }) {
  return (
    <li className={`chat-msg${mine ? ' is-mine' : ''}`}>
      <p className="chat-meta">
        <strong>{mine ? 'You' : m.displayName || 'Someone'}</strong> {timeOf(m.time)}
      </p>
      <p className="chat-text">
        {m.type === 'text' ? (
          m.message
        ) : m.link && /^https:\/\//.test(m.link) ? (
          <a className="chat-file" href={m.link} target="_blank" rel="noopener noreferrer">
            <IconFile width={16} height={16} />
            {m.type === 'image' ? 'Open image' : m.name || 'Open file'}
          </a>
        ) : (
          'Shared a file'
        )}
      </p>
    </li>
  )
})

/**
 * The last 200 messages. Re-renders only on chatUpdate (not while typing). Follows new
 * messages only when the reader is at the bottom; scrolling up to read stays put.
 */
const ChatList = memo(function ChatList({
  selfUserId,
  atBottomRef,
}: {
  selfUserId: string
  atBottomRef: React.MutableRefObject<boolean>
}) {
  const meeting = useMeetingObject()
  const messages = useChat(meeting)
  const listRef = useRef<HTMLOListElement>(null)

  useLayoutEffect(() => {
    const el = listRef.current
    if (el && atBottomRef.current) el.scrollTop = el.scrollHeight
  }, [messages, atBottomRef])

  if (!messages.length) {
    return (
      <div className="panel-empty">
        <p>No messages yet. Say hello to the class.</p>
      </div>
    )
  }
  return (
    <ol
      className="chat-list"
      ref={listRef}
      onScroll={(e) => {
        const el = e.currentTarget
        atBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < STICK_PX
      }}
    >
      {messages.map((m) => (
        <Message key={m.id} m={m} mine={m.userId === selfUserId} />
      ))}
    </ol>
  )
})

export function ChatPanel({ selfUserId }: { selfUserId: string }) {
  const meeting = useMeetingObject()
  const [text, setText] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [sending, setSending] = useState(false)
  const alive = useRef(true)
  const atBottomRef = useRef(true)
  useEffect(
    () => () => {
      alive.current = false
    },
    [],
  )

  const send = async (e: React.FormEvent) => {
    e.preventDefault()
    const body = text.trim()
    if (!body || sending) return
    setSending(true)
    setError(null)
    // Your own message always scrolls into view
    atBottomRef.current = true
    try {
      await meeting.chat.sendTextMessage(body)
      if (alive.current) setText('')
    } catch (err) {
      if (alive.current)
        setError(err instanceof Error ? err.message : 'Message not sent. Try again.')
    } finally {
      if (alive.current) setSending(false)
    }
  }

  return (
    <div className="chat">
      <ChatList selfUserId={selfUserId} atBottomRef={atBottomRef} />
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
