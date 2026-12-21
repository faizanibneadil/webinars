import { Paperclip } from 'lucide-react'
import React, { memo } from 'react'

import { cn } from '@/lib/utils'

import type { ChatMessage as Message } from '../useMeeting'

const timeOf = (t?: Date | string) => {
  if (!t) return ''
  const d = new Date(t)
  return Number.isNaN(d.getTime())
    ? ''
    : d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
}

/** One chat message; yours sit on the right. */
export const ChatMessage = memo(function ChatMessage({ m, mine }: { m: Message; mine: boolean }) {
  return (
    <li
      className={cn('grid max-w-[85%] gap-1', mine ? 'justify-items-end self-end' : 'self-start')}
    >
      <p className="m-0 text-xs text-muted-foreground">
        <strong className="font-semibold text-foreground">
          {mine ? 'You' : m.displayName || 'Someone'}
        </strong>{' '}
        {timeOf(m.time)}
      </p>
      <p
        className={cn(
          'm-0 rounded-2xl px-3 py-2 text-sm whitespace-pre-wrap [overflow-wrap:anywhere]',
          mine ? 'rounded-tr-sm bg-board text-chalk' : 'rounded-tl-sm bg-muted text-foreground',
        )}
      >
        {m.type === 'text' ? (
          m.message
        ) : m.link && /^https:\/\//.test(m.link) ? (
          <a
            className="inline-flex items-center gap-1.5 font-semibold underline underline-offset-2"
            href={m.link}
            target="_blank"
            rel="noopener noreferrer"
          >
            <Paperclip className="size-4" aria-hidden />
            {m.type === 'image' ? 'Open image' : m.name || 'Open file'}
          </a>
        ) : (
          'Shared a file'
        )}
      </p>
    </li>
  )
})
