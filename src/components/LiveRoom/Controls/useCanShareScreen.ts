'use client'

import { useState } from 'react'

/** Phone browsers have no screen sharing: the share button is left out there. */
export function useCanShareScreen(): boolean {
  const [can] = useState(
    () => typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getDisplayMedia),
  )
  return can
}
