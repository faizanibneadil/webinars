import { Presentation } from 'lucide-react'
import React from 'react'

/**
 * What the stage shows while the teacher's camera and screen are both off: the image the
 * teacher picked (the class thumbnail by default), or a plain board with no image at all.
 */
export function StageImage({ src }: { src: string | null }) {
  if (!src) {
    return (
      <div
        data-testid="stage-image"
        className="absolute inset-0 grid place-items-center bg-board-2 text-chalk-muted/40"
      >
        <Presentation aria-hidden className="size-[clamp(40px,18cqmin,96px)]" strokeWidth={1.25} />
      </div>
    )
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- any uploaded size; shown as is
    <img
      data-testid="stage-image"
      src={src}
      alt=""
      className="absolute inset-0 size-full bg-board-2 object-contain"
    />
  )
}
