/** A stage tile: 16:9, sized by the grid (--tile-w) or fixed in the strip under a screen. */
export const tileClass = (small?: boolean) =>
  [
    'relative m-0 aspect-video max-h-full min-h-0 overflow-hidden rounded-[14px] bg-board-2 shadow-[inset_0_0_0_1px_var(--color-board-line)]',
    small ? 'w-[clamp(120px,18vw,220px)] shrink-0' : 'w-(--tile-w)',
  ].join(' ')
