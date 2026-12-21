import React from 'react'

/** The round "please wait" spinner on the dark room screens. */
export function Spinner() {
  return (
    <div
      aria-hidden
      className="mt-2 size-10 rounded-full border-3 border-board-line border-t-marigold motion-safe:animate-spin"
    />
  )
}
