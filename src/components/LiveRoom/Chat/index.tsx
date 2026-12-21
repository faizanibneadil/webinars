'use client'

import { SendHorizontal } from 'lucide-react'
import React, { useEffect, useRef, useState } from 'react'

import { panelStyles } from '../panelStyles'
import { useMeetingObject } from '../useMeeting'
import { ChatList } from './ChatList'

/** The class chat: messages, and the input pinned under them. */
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
    <div className="flex min-h-0 flex-1 flex-col">
      <ChatList selfUserId={selfUserId} atBottomRef={atBottomRef} />
      <form onSubmit={send} className="grid shrink-0 gap-1 border-t border-border p-3">
        <div className="flex items-center gap-2">
          <label className="sr-only" htmlFor="chat-input">
            Message
          </label>
          <input
            id="chat-input"
            value={text}
            maxLength={1000}
            placeholder="Message the class"
            autoComplete="off"
            enterKeyHint="send"
            onChange={(e) => setText(e.target.value)}
            className="h-11 w-0 min-w-0 flex-1 rounded-full border border-input bg-background px-4 text-base placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brand sm:text-sm"
          />
          <button
            type="submit"
            aria-label="Send"
            disabled={sending || !text.trim()}
            className="grid size-11 shrink-0 place-items-center rounded-full bg-board text-chalk transition-colors hover:bg-board-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:opacity-40"
          >
            <SendHorizontal className="size-5" aria-hidden />
          </button>
        </div>
        {error ? <p className={panelStyles.error}>{error}</p> : null}
      </form>
    </div>
  )
}
