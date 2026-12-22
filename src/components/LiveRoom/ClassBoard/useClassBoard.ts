'use client'

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'

import { freshBoard, isBoardOpen } from '@/components/Whiteboard/board'
import { type BoardStore, createBoardStore } from '@/components/Whiteboard/boardStore'
import { readItems } from '@/components/Whiteboard/readItem'

import { tryBroadcast } from '../tryBroadcast'
import { isPresenterPreset, MSG_BOARD, MSG_BOARD_SYNC, PRESENTERS } from '../types'
import { type Meeting, presenterPeerIds, useMeetingEvent } from '../useMeeting'
import { readSavedBoard, saveBoard } from './boardMemory'
import { createBoardOutbox } from './boardOutbox'

const SAVE_EVERY_MS = 1000
const WIPE_AFTER_MS = 4000

export type ClassBoard = { store: BoardStore; open: boolean; setOpen: (open: boolean) => void }

/**
 * The class's whiteboard, the same on every screen. Teachers send what they change; whoever
 * joins, or comes back after a connection drop, asks the teachers for all of it. Every teacher
 * answers (the newest version of each item wins, so a second answer does no harm). Only
 * teachers' messages count: whatever a student sends changes nobody's board.
 */
export function useClassBoard({
  meeting,
  roomId,
  presenter,
  enabled,
}: {
  meeting: Meeting
  roomId: number
  presenter: boolean
  /** The class has a whiteboard */
  enabled: boolean
}): ClassBoard {
  const [store] = useState(createBoardStore)
  const outbox = useRef<ReturnType<typeof createBoardOutbox> | null>(null)

  const ask = useCallback(
    () => tryBroadcast(meeting, MSG_BOARD_SYNC, { at: Date.now() }, PRESENTERS),
    [meeting],
  )

  // Teachers: share every change, and keep the board through a page reload
  useEffect(() => {
    if (!enabled || !presenter) return
    const box = createBoardOutbox(store.get, async (items, to) =>
      meeting.participants.broadcastMessage(
        MSG_BOARD,
        { items },
        to ? { participantIds: to } : undefined,
      ),
    )
    outbox.current = box
    const offEdit = store.onEdit(box.change)

    const session = String(meeting.meta?.sessionId ?? '')
    const saved = readSavedBoard(roomId, session)
    store.receive(saved)
    if (saved.length) box.change(store.get().items.keys())
    // The only teacher, on a new computer: students may still show a board nobody here has.
    // Start everyone over from the moment this teacher came in (what they did since is newer
    // and stays), but only once another teacher had the time to show up and answer
    const entered = Date.now()
    const wipe = setTimeout(() => {
      const hasOlder = [...store.get().items.values()].some((i) => i.v < entered)
      if (hasOlder || presenterPeerIds(meeting).length) return
      const start = freshBoard(entered)
      store.receive(start)
      box.change(start.map((i) => i.id))
    }, WIPE_AFTER_MS)

    let timer: ReturnType<typeof setTimeout> | null = null
    const save = () => {
      timer = null
      saveBoard(roomId, session, store.get())
    }
    const offStore = store.subscribe(() => (timer ??= setTimeout(save, SAVE_EVERY_MS)))
    window.addEventListener('pagehide', save)
    return () => {
      clearTimeout(wipe)
      offEdit()
      offStore()
      window.removeEventListener('pagehide', save)
      if (timer) clearTimeout(timer)
      save()
      box.close()
      outbox.current = null
    }
  }, [enabled, presenter, meeting, roomId, store])

  useMeetingEvent(
    enabled ? meeting.participants : null,
    'broadcastedMessage',
    useCallback(
      (m: { type: string; payload: Record<string, unknown>; peerId: string }) => {
        if (m.type === MSG_BOARD_SYNC) outbox.current?.answer(m.peerId)
        if (m.type !== MSG_BOARD) return
        try {
          const sender = meeting.participants.joined.get(m.peerId)
          if (isPresenterPreset(sender?.presetName)) store.receive(readItems(m.payload?.items))
        } catch {
          /* sender already gone */
        }
      },
      [meeting, store],
    ),
  )

  useEffect(() => {
    if (enabled) void ask()
  }, [enabled, ask])
  // The SDK reconnected by itself: get what was missed, and share again what may not have
  // reached the others
  useMeetingEvent(
    enabled ? meeting.self : null,
    'roomJoined',
    useCallback(
      (p?: { reconnected?: boolean }) => {
        if (!p?.reconnected) return
        void ask()
        outbox.current?.change(store.get().items.keys())
      },
      [ask, store],
    ),
  )

  const isOpen = useCallback(() => enabled && isBoardOpen(store.get()), [enabled, store])
  const open = useSyncExternalStore(store.subscribe, isOpen, isOpen)
  const setOpen = useCallback(
    (on: boolean) => store.edit([{ id: 'open', kind: 'open', on }]),
    [store],
  )
  return { store, open, setOpen }
}
