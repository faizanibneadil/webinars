'use client'

import { MessageSquare } from 'lucide-react'
import React, { memo, useLayoutEffect, useRef } from 'react'

import { panelStyles } from '../panelStyles'
import { useChat, useMeetingObject } from '../useMeeting'
import { ChatMessage } from './ChatMessage'

/** Closer than this to the bottom counts as "at the bottom" (follow new messages). */
const STICK_PX = 80

/**
 * The last 200 messages. Re-renders only on chatUpdate (not while typing). Follows new
 * messages only when the reader is at the bottom; scrolling up to read stays put.
 */
export const ChatList = memo(function ChatList({
  selfUserId,
  atBottomRef,
}: {
  selfUserId: string
  atBottomRef: React.MutableRefObject<boolean>
}) {
  const messages = useChat(useMeetingObject())
  const listRef = useRef<HTMLOListElement>(null)

  useLayoutEffect(() => {
    const el = listRef.current
    if (el && atBottomRef.current) el.scrollTop = el.scrollHeight
  }, [messages, atBottomRef])

  if (!messages.length) {
    return (
      <div className={panelStyles.empty}>
        <MessageSquare aria-hidden />
        <p className="m-0">No messages yet. Say hello to the class.</p>
      </div>
    )
  }
  return (
    <ol
      ref={listRef}
      aria-label="Messages"
      className="m-0 flex min-h-0 flex-1 list-none flex-col gap-3 overflow-y-auto overscroll-contain p-4"
      onScroll={(e) => {
        const el = e.currentTarget
        atBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < STICK_PX
      }}
    >
      {messages.map((m) => (
        <ChatMessage key={m.id} m={m} mine={m.userId === selfUserId} />
      ))}
    </ol>
  )
})
