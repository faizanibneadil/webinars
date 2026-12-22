'use client'

import { useSyncExternalStore } from 'react'

import type { Board } from './board'
import type { BoardStore } from './boardStore'

/** The board as it is now; re-renders on every change to it. */
export const useBoard = (store: BoardStore): Board =>
  useSyncExternalStore(store.subscribe, store.get, store.get)
