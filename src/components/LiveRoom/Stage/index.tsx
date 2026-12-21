'use client'

import React, { memo, useMemo, useState } from 'react'

import { cn } from '@/lib/utils'

import type { Person } from '../people'
import {
  useActiveIds,
  useBoard,
  useMediaQuery,
  useMeetingObject,
  useStagePeople,
} from '../useMeeting'
import { BoardHost } from './BoardHost'
import { openedByStudent } from './openedByStudent'
import { ScreenVideo } from './ScreenVideo'
import { Tile } from './Tile'
import { tileClass } from './tileStyles'

/** Most tiles on the stage at once (matches the presets' max_video_streams). */
export const STAGE_CAP_DESKTOP = 9
export const STAGE_CAP_MOBILE = 4

/** Grid size for n tiles: each tile is as large as fits by width and by height (16:9). */
const gridVars = (n: number): React.CSSProperties => {
  const cols = n <= 1 ? 1 : n <= 4 ? 2 : 3
  const rows = Math.ceil(n / cols)
  const gap = '0.75rem'
  return {
    '--tile-w': `min(calc((100cqw - ${cols - 1} * ${gap}) / ${cols}), calc((100cqh - ${rows - 1} * ${gap}) / ${rows} * 16 / 9))`,
  } as React.CSSProperties
}

/**
 * The stage. One stable list of tiles (keyed by userId) in one parent: a grid of everyone on
 * stage, or, while a screen is shared or the whiteboard is open, the content big with the
 * tiles in a strip. Switching layouts never remounts a tile or its <video>.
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
    <div
      className={cn(
        'min-h-0 min-w-0 flex-1',
        focus ? 'grid grid-rows-[minmax(0,1fr)_auto] gap-3' : 'flex flex-col',
      )}
    >
      <div className="flex min-h-0" hidden={!focus}>
        {boardEl ? <BoardHost element={boardEl} hidden={!boardOpen} readOnly={!presenter} /> : null}
        <div
          className="relative flex-1 overflow-hidden rounded-[14px] bg-black"
          hidden={boardOpen || !sharer}
        >
          <ScreenVideo sharer={sharer} />
          {sharer ? (
            <p className="absolute bottom-2 left-2 m-0 max-w-[calc(100%-1rem)] truncate rounded-lg bg-board/80 px-2 py-1 text-sm font-semibold text-chalk">
              {sharer.isSelf ? 'You are sharing your screen' : `${sharer.name} is sharing`}
            </p>
          ) : null}
        </div>
      </div>
      {!count && !focus ? (
        <div className="m-auto max-w-[40ch] px-4 text-center">
          <h2 className="m-0 mb-2 font-display text-[clamp(1.375rem,2.6vw,2.25rem)] leading-tight font-bold tracking-tight text-balance">
            {presenter ? 'Turn on your camera or share your screen' : 'Waiting for the teacher'}
          </h2>
          <p className="m-0 text-chalk-muted">
            {presenter
              ? 'Students see whoever is on stage here.'
              : 'The teacher appears here as soon as they are on stage.'}
          </p>
        </div>
      ) : null}
      <div
        className={
          focus
            ? 'flex gap-2 overflow-x-auto pb-0.5'
            : 'flex min-h-0 flex-1 flex-wrap content-center justify-center gap-3 @container-size'
        }
        style={focus ? undefined : gridVars(count)}
        hidden={!count}
      >
        {shown.map((p) => (
          <Tile key={p.userId} person={p} small={focus} />
        ))}
        {more ? (
          <figure
            className={cn(
              tileClass(focus),
              'grid place-items-center font-display text-2xl font-bold text-chalk-muted',
            )}
          >
            <span>+{more}</span>
            <figcaption className="sr-only">{more} more on stage</figcaption>
          </figure>
        ) : null}
      </div>
    </div>
  )
})
