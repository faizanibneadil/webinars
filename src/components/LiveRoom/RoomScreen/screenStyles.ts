/** Shared classes for the full-screen room messages (lobby, waiting, ended...). */
export const screenStyles = {
  heading:
    'm-0 font-display text-[clamp(1.75rem,3.2vw,2.625rem)] leading-[1.1] font-bold tracking-tight text-balance',
  text: 'm-0 max-w-[52ch] text-chalk-muted',
  actions: 'mt-2 flex flex-wrap items-center justify-center gap-x-6 gap-y-4',
  primary:
    'inline-flex h-11 min-w-44 items-center justify-center rounded-lg bg-marigold px-6 font-semibold text-on-marigold no-underline transition-colors hover:bg-marigold-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-marigold disabled:opacity-60',
  link: 'font-semibold text-chalk underline underline-offset-4 hover:text-marigold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-marigold',
}
