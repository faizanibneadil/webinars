'use client'

import React, { useEffect, useRef, useState } from 'react'

import { IconFile, IconSend } from './icons'
import type { Meeting } from './useMeeting'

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
