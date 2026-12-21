/** Shared classes for the light side panels and phone tabs (people, hands, chat, devices). */
export const panelStyles = {
  /** The scrolling body of a panel */
  scroll: 'min-h-0 flex-1 overflow-y-auto overscroll-contain p-4',
  section: 'grid gap-2',
  sectionTitle: 'm-0 text-xs font-semibold tracking-wide text-muted-foreground uppercase',
  note: 'm-0 text-sm text-muted-foreground',
  empty:
    'grid flex-1 place-content-center justify-items-center gap-3 p-6 text-center text-sm text-muted-foreground [&_svg]:size-7',
  list: 'm-0 grid list-none gap-1 p-0',
  row: 'grid gap-2 rounded-xl px-2 py-1.5',
  btn: 'inline-flex h-9 items-center justify-center rounded-lg border border-border bg-background px-3 text-sm font-semibold whitespace-nowrap transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brand disabled:opacity-50',
  btnAccent:
    'inline-flex h-9 items-center justify-center rounded-lg bg-board px-3 text-sm font-semibold whitespace-nowrap text-chalk transition-colors hover:bg-board-2 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brand disabled:opacity-50',
  btnDanger:
    'inline-flex h-9 items-center justify-center rounded-lg px-3 text-sm font-semibold whitespace-nowrap text-destructive transition-colors hover:bg-danger-bg focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-destructive disabled:opacity-50',
  select:
    'h-9 min-w-0 rounded-lg border border-input bg-background px-2 text-sm focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brand disabled:opacity-50',
  error: 'm-0 text-sm text-destructive',
}
