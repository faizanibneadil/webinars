'use client'

import { useMemo, useState } from 'react'

import type { Person } from '../people'
import { type StageCamera, stageCameras } from './stageCameras'

const sameSpots = (a: StageCamera[], b: StageCamera[]) =>
  a.length === b.length &&
  a.every((c, i) => c.person.userId === b[i].person.userId && c.slot === b[i].slot)

/** The cameras on the stage, each keeping its spot while it stays on (see stageCameras). */
export function useStageCameras(people: Person[], hostId: number | null): StageCamera[] {
  const [shown, setShown] = useState<StageCamera[]>([])
  const cameras = useMemo(() => stageCameras(people, hostId, shown), [people, hostId, shown])
  // Remember who is where, so the next change keeps them in place
  if (!sameSpots(cameras, shown)) setShown(cameras)
  return cameras
}
