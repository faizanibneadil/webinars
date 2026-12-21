import React from 'react'

/*
 * Loading skeletons for loading.tsx files and <Suspense> fallbacks.
 *
 * They reuse the real layout classes (page-head, panel, rows, stat-grid, bcards, facts, ...)
 * and put placeholder bars where text would be, so the page keeps its size and position when
 * the content streams in. Everything inside <LoadingRegion> is aria-hidden; screen readers
 * only hear one "Loading…" status. Styles: styles/loading.css.
 */

type Size = number | string
const css = (v: Size | undefined) => (typeof v === 'number' ? `${v}px` : v)

/**
 * The announced wrapper of a loading screen: role="status", aria-busy and a visually hidden
 * label. Its children are decorative and hidden from assistive tech.
 */
export function LoadingRegion({
  label = 'Loading…',
  className = '',
  children,
}: {
  label?: string
  className?: string
  children: React.ReactNode
}) {
  return (
    <div className={`skel-region ${className}`.trim()} role="status" aria-busy="true">
      <span className="sr-only">{label}</span>
      <div className="skel-visual" aria-hidden="true">
        {children}
      </div>
    </div>
  )
}

/** A block placeholder (avatar, thumbnail, button, input, media). */
export function Skeleton({
  width,
  height,
  radius,
  dark,
  className = '',
}: {
  width?: Size
  height?: Size
  radius?: Size
  /** On board (dark green) surfaces */
  dark?: boolean
  className?: string
}) {
  return (
    <span
      className={`skel${dark ? ' skel-dark' : ''} ${className}`.trim()}
      style={{ width: css(width), height: css(height), borderRadius: css(radius) }}
    />
  )
}

/**
 * One line of text: one line-height tall with a rounded bar in the middle, so it takes the
 * same space as the text it stands for. Put it inside the real element (h1, h3, p.meta, ...)
 * to inherit its font size and line height.
 */
export function SkeletonLine({
  width = '100%',
  dark,
  inline,
}: {
  width?: Size
  dark?: boolean
  /** Inline-block, for a line that sits next to other content */
  inline?: boolean
}) {
  return (
    <span
      className={`skel-line${dark ? ' skel-dark' : ''}${inline ? ' is-inline' : ''}`}
      style={{ width: css(width) }}
    />
  )
}

/** A few lines of a paragraph; the last one is shorter. */
export function SkeletonText({
  lines = 3,
  widths,
  dark,
  className = '',
}: {
  lines?: number
  /** One width per line; defaults to full lines with a 60% last line */
  widths?: Size[]
  dark?: boolean
  className?: string
}) {
  const list =
    widths ??
    Array.from({ length: lines }, (_, i) => (i === lines - 1 && lines > 1 ? '60%' : '100%'))
  return (
    <span className={`skel-text ${className}`.trim()}>
      {list.map((w, i) => (
        <SkeletonLine key={i} width={w} dark={dark} />
      ))}
    </span>
  )
}

/** A button-sized block ("sm" = btn-sm, "lg" = btn-lg). */
export const SkeletonButton = ({
  width = 112,
  size = 'md',
  dark,
}: {
  width?: Size
  size?: 'sm' | 'md' | 'lg'
  dark?: boolean
}) => <Skeleton className={`skel-btn is-${size}`} width={width} dark={dark} />

/** Mirrors <PageHeader>: optional back link, title, subtitle and action buttons. */
export function SkeletonPageHeader({
  title = '38%',
  subtitle,
  back = false,
  actions = [],
  lead = false,
}: {
  title?: Size
  /** Width of the subtitle line; no subtitle when left out */
  subtitle?: Size
  back?: boolean
  /** Widths of the action buttons on the right */
  actions?: Size[]
  /** Date block before the title (teacher class page) */
  lead?: boolean
}) {
  const titleBlock = (
    <div>
      <div className="page-title-row">
        <h1 className="skel-grow">
          <SkeletonLine width={title} />
        </h1>
      </div>
      {subtitle ? (
        <p>
          <SkeletonLine width={subtitle} />
        </p>
      ) : null}
    </div>
  )
  return (
    <header className="page-head skel-page-head">
      <div className="skel-grow">
        {back ? (
          <span className="back-link">
            <SkeletonLine width={96} />
          </span>
        ) : null}
        {lead ? (
          <div className="detail-title">
            <Skeleton className="skel-date" />
            {titleBlock}
          </div>
        ) : (
          titleBlock
        )}
      </div>
      {actions.length ? (
        <div className="actions">
          {actions.map((w, i) => (
            <SkeletonButton key={i} width={w} />
          ))}
        </div>
      ) : null}
    </header>
  )
}

/** Mirrors <StatGrid> with <StatTile>s. */
export function SkeletonStatGrid({ count = 4, notes = true }: { count?: number; notes?: boolean }) {
  return (
    <ul className="stat-grid">
      {Array.from({ length: count }, (_, i) => (
        <li key={i} className="stat-tile">
          <span className="stat-label">
            <SkeletonLine width="62%" />
          </span>
          <span className="stat-value">
            <SkeletonLine width={48} />
          </span>
          {notes ? (
            <span className="stat-note">
              <SkeletonLine width="44%" />
            </span>
          ) : null}
        </li>
      ))}
    </ul>
  )
}

export type RowLead = 'date' | 'thumb' | 'none'

const ROW_TITLES = ['58%', '44%', '66%', '50%', '38%', '62%', '47%', '55%']
const ROW_METAS = ['40%', '52%', '34%', '46%', '30%', '42%', '36%', '48%']

/** One list row, the same grid as .row (lead tile, title + meta, side). */
export function SkeletonRow({
  lead = 'date',
  side,
  index = 0,
  meta = true,
  className = '',
}: {
  /** Extra row class, e.g. "class-row" to get the ClassRow phone layout */
  className?: string
  lead?: RowLead
  /** Width of a trailing badge or button; none when left out */
  side?: Size
  index?: number
  meta?: boolean
}) {
  return (
    <li>
      <div className={`row${lead === 'none' ? ' no-thumb' : ''} ${className}`.trim()}>
        {lead === 'date' ? <Skeleton className="date-block skel-date" /> : null}
        {lead === 'thumb' ? <Skeleton className="thumb skel-thumb" /> : null}
        <div>
          <h3>
            <SkeletonLine width={ROW_TITLES[index % ROW_TITLES.length]} />
          </h3>
          {meta ? (
            <p className="meta">
              <SkeletonLine width={ROW_METAS[index % ROW_METAS.length]} />
            </p>
          ) : null}
        </div>
        {side ? (
          <div className="side">
            <Skeleton className="skel-pill" width={side} />
          </div>
        ) : null}
      </div>
    </li>
  )
}

/** Mirrors a <ul className="rows"> list (ClassRow, StudentRow, request rows, ...). */
export function SkeletonRows({
  count = 4,
  lead = 'date',
  side,
  meta = true,
  rowClassName,
}: {
  count?: number
  lead?: RowLead
  side?: Size
  meta?: boolean
  /** Extra class on every row, e.g. "class-row" */
  rowClassName?: string
}) {
  return (
    <ul className="rows">
      {Array.from({ length: count }, (_, i) => (
        <SkeletonRow
          key={i}
          index={i}
          lead={lead}
          side={side}
          meta={meta}
          className={rowClassName}
        />
      ))}
    </ul>
  )
}

/** Mirrors <Section>: a titled block on overview pages. */
export function SkeletonSection({
  title = 140,
  action = true,
  children,
}: {
  title?: Size
  action?: boolean
  children: React.ReactNode
}) {
  return (
    <section className="app-section">
      <div className="section-title">
        <h2 className="skel-grow">
          <SkeletonLine width={title} />
        </h2>
        {action ? <SkeletonButton size="sm" width={96} /> : null}
      </div>
      {children}
    </section>
  )
}

/** Mirrors <Panel>: header bar (title + optional action) and a body or flush list. */
export function SkeletonPanel({
  title = 140,
  action,
  flush = false,
  className = '',
  children,
}: {
  title?: Size | false
  /** Width of a header action (btn-sm) */
  action?: Size
  /** Body without padding (lists, tables) */
  flush?: boolean
  className?: string
  children?: React.ReactNode
}) {
  if (title === false) {
    return <section className={`panel ${className}`.trim()}>{children}</section>
  }
  return (
    <section className={`panel panel-flush ${className}`.trim()}>
      <div className="panel-head">
        <h2 className="skel-grow">
          <SkeletonLine width={title} />
        </h2>
        {action ? (
          <div className="panel-actions">
            <SkeletonButton size="sm" width={action} />
          </div>
        ) : null}
      </div>
      {flush ? children : <div className="panel-body">{children}</div>}
    </section>
  )
}

const FACT_WIDTHS = ['70%', '40%', '55%', '62%', '48%', '66%', '36%']

/** Mirrors a <dl className="facts"> list (Details panels). */
export function SkeletonFacts({ count = 5 }: { count?: number }) {
  return (
    <dl className="facts">
      {Array.from({ length: count }, (_, i) => (
        <React.Fragment key={i}>
          <dt>
            <SkeletonLine width={64} />
          </dt>
          <dd>
            <SkeletonLine width={FACT_WIDTHS[i % FACT_WIDTHS.length]} />
          </dd>
        </React.Fragment>
      ))}
    </dl>
  )
}

/** Mirrors a data table inside a panel (.table-wrap > .table). */
export function SkeletonTable({
  rows = 6,
  columns = 4,
  avatar = false,
  action,
  className = '',
  tableClassName = '',
}: {
  rows?: number
  columns?: number
  /** First cell is a person (avatar, name, and a meta line on phones), like PersonCell */
  avatar?: boolean
  /** Width of a trailing action button (btn-sm) in its own last column */
  action?: Size
  className?: string
  tableClassName?: string
}) {
  const cols = Array.from({ length: columns }, (_, i) => i)
  return (
    <div className={`table-wrap ${className}`.trim()}>
      <table className={`table skel-table ${tableClassName}`.trim()}>
        <thead>
          <tr>
            {cols.map((c) => (
              <th key={c} className={c > 0 ? 'col-wide' : undefined}>
                <SkeletonLine width={c === 0 ? 72 : 56} />
              </th>
            ))}
            {action ? <th className="col-actions" /> : null}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: rows }, (_, r) => (
            <tr key={r}>
              {cols.map((c) => (
                <td key={c} className={c > 0 ? 'col-wide' : undefined}>
                  {c === 0 && avatar ? (
                    <span className="admin-person">
                      <Skeleton className="admin-person-avatar skel-avatar" />
                      <span className="admin-person-text skel-grow">
                        <span className="admin-person-name">
                          <SkeletonLine width={ROW_TITLES[r % ROW_TITLES.length]} />
                        </span>
                        <span className="admin-person-meta on-phones">
                          <SkeletonLine width={ROW_METAS[r % ROW_METAS.length]} />
                        </span>
                      </span>
                    </span>
                  ) : (
                    <SkeletonLine
                      width={c === 0 ? ROW_TITLES[r % ROW_TITLES.length] : ROW_METAS[(r + c) % 8]}
                    />
                  )}
                </td>
              ))}
              {action ? (
                <td className="col-actions">
                  <span className="skel-row-actions">
                    <SkeletonButton size="sm" width={action} />
                  </span>
                </td>
              ) : null}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** Mirrors <PageTabs> (underline link tabs). */
export function SkeletonTabs({ widths = [72, 56] }: { widths?: Size[] }) {
  return (
    <div className="tabs skel-tabs">
      {widths.map((w, i) => (
        <span key={i} className="skel-tab">
          <SkeletonLine width={w} />
        </span>
      ))}
    </div>
  )
}

/** Mirrors a search toolbar: a search input and optional filter select. */
export function SkeletonToolbar({
  select = false,
  className = 'toolbar',
}: {
  select?: boolean
  className?: string
}) {
  return (
    <div className={className}>
      <span className="search">
        <Skeleton className="skel-input" />
      </span>
      {select ? <Skeleton className="skel-input" width={148} /> : null}
    </div>
  )
}

/** Mirrors the board hero (next class / join panel). */
export function SkeletonHero({ className = '' }: { className?: string }) {
  return (
    <section className={`next-class on-board ${className}`.trim()}>
      <div>
        <h2>
          <SkeletonLine width="52%" dark />
        </h2>
        <p>
          <SkeletonLine width="38%" dark />
        </p>
      </div>
      <SkeletonButton size="lg" width={128} dark />
    </section>
  )
}

/** Mirrors the browse / recordings card grid (.bcards). */
export function SkeletonCards({
  count = 6,
  media = false,
}: {
  count?: number
  /** Cards start with a 16:9 media surface (recordings) */
  media?: boolean
}) {
  return (
    <ul className="bcards">
      {Array.from({ length: count }, (_, i) => (
        <li key={i}>
          <div className={`bcard${media ? ' rcard has-media' : ''}`}>
            {media ? (
              <Skeleton className="rcard-media skel-media" />
            ) : (
              <span className="bcard-lead">
                <Skeleton className="skel-date" />
              </span>
            )}
            <div className="bcard-body">
              {media ? null : (
                <p className="bcard-when">
                  <SkeletonLine width="46%" />
                </p>
              )}
              <h2>
                <SkeletonLine width={ROW_TITLES[i % ROW_TITLES.length]} />
              </h2>
              <p className="bcard-meta">
                <SkeletonLine width={ROW_METAS[i % ROW_METAS.length]} />
              </p>
              {media ? null : (
                <div className="bcard-foot">
                  <Skeleton className="skel-pill" width={92} />
                </div>
              )}
            </div>
          </div>
        </li>
      ))}
    </ul>
  )
}

/** Form field: label line and an input (or textarea) block. */
export function SkeletonField({
  label = 72,
  textarea = false,
  hint,
}: {
  label?: Size
  textarea?: boolean
  /** Width of a hint line under the input */
  hint?: Size
}) {
  return (
    <div className="field">
      <span className="label">
        <SkeletonLine width={label} />
      </span>
      <Skeleton className={textarea ? 'skel-input skel-textarea' : 'skel-input'} />
      {hint ? (
        <span className="hint">
          <SkeletonLine width={hint} />
        </span>
      ) : null}
    </div>
  )
}

/**
 * Mirrors a settings panel of the class / course forms: heading, fields, an optional
 * thumbnail picker and an optional list of on/off switches.
 */
export function SkeletonSettingsPanel({
  fields = 0,
  textarea = false,
  media = false,
  switches = 0,
}: {
  fields?: number
  /** The second field is a textarea (description) */
  textarea?: boolean
  /** Thumbnail picker at the end */
  media?: boolean
  switches?: number
}) {
  return (
    <section className="panel settings-panel">
      <h2>
        <SkeletonLine width={150} />
      </h2>
      {Array.from({ length: fields }, (_, i) => (
        <SkeletonField key={i} label={[48, 88, 64, 72][i % 4]} textarea={textarea && i === 1} />
      ))}
      {media ? (
        <div className="thumb-field">
          <Skeleton className="skel-preview" />
          <SkeletonButton size="sm" width={120} />
        </div>
      ) : null}
      {switches ? (
        <div className="switch-list">
          {Array.from({ length: switches }, (_, i) => (
            <div key={i} className="switch-row">
              <span className="text skel-grow">
                <strong>
                  <SkeletonLine width={[96, 64, 120, 88][i % 4]} />
                </strong>
                <span>
                  <SkeletonLine width="70%" />
                </span>
              </span>
              <Skeleton className="skel-switch" />
            </div>
          ))}
        </div>
      ) : null}
    </section>
  )
}

/** Mirrors the sticky save bar under the class / course forms. */
export function SkeletonFormBar({ buttons = [120] }: { buttons?: Size[] }) {
  return (
    <div className="form-bar">
      <p className="form-bar-note skel-grow">
        <SkeletonLine width="42%" />
      </p>
      <div className="form-bar-actions">
        {buttons.map((w, i) => (
          <SkeletonButton key={i} width={w} />
        ))}
      </div>
    </div>
  )
}

/**
 * A whole loading page inside the app shell: the announced region, a page header and the
 * body. Most loading.tsx files are one of these.
 */
export function PageSkeleton({
  label,
  header,
  children,
}: {
  label?: string
  header?: React.ComponentProps<typeof SkeletonPageHeader>
  children?: React.ReactNode
}) {
  return (
    <LoadingRegion label={label}>
      <SkeletonPageHeader {...header} />
      {children}
    </LoadingRegion>
  )
}
