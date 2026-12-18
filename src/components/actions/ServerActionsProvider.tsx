'use client'

import React, { createContext, useContext } from 'react'

import type { ServerActions } from '@/actions'

const ServerActionsContext = createContext<ServerActions | null>(null)

/**
 * Makes the app's server actions (src/actions) available to client components. Mounted
 * once in the (frontend) root layout, which passes `serverActions` from '@/actions'.
 * Tests or stories can pass fakes with the same shape.
 */
export function ServerActionsProvider({
  actions,
  children,
}: {
  actions: ServerActions
  children: React.ReactNode
}) {
  return <ServerActionsContext.Provider value={actions}>{children}</ServerActionsContext.Provider>
}

/** The server actions, grouped by domain: `const { webinars } = useServerActions()`. */
export function useServerActions(): ServerActions {
  const actions = useContext(ServerActionsContext)
  if (!actions) throw new Error('useServerActions() needs a <ServerActionsProvider> above it.')
  return actions
}
