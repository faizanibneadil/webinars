import React from 'react'

type P = React.SVGProps<SVGSVGElement>

const base = (props: P) => ({
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
  ...props,
})

/** Brand mark: a chalkboard with a play triangle. */
export const BrandMark = (props: P) => (
  <svg viewBox="0 0 34 34" aria-hidden className="brand-mark" {...props}>
    <rect x="1" y="3" width="32" height="24" rx="7" fill="#ffc83d" />
    <path d="M14 10.5v9l7.5-4.5z" fill="#0e2a22" />
    <path d="M11 31h12" stroke="#ffc83d" strokeWidth="2.5" strokeLinecap="round" />
  </svg>
)

export const IconLive = (props: P) => (
  <svg {...base(props)}>
    <rect x="3" y="5" width="13" height="14" rx="3" />
    <path d="m16 10 5-3v10l-5-3" />
  </svg>
)

export const IconRecording = (props: P) => (
  <svg {...base(props)}>
    <circle cx="12" cy="12" r="9" />
    <path d="M10 8.5v7l5.5-3.5z" />
  </svg>
)

export const IconCourse = (props: P) => (
  <svg {...base(props)}>
    <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z" />
    <path d="M4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5" />
    <path d="M9 8h7M9 12h5" />
  </svg>
)

export const IconBoard = (props: P) => (
  <svg {...base(props)}>
    <rect x="3" y="4" width="18" height="12" rx="2" />
    <path d="M8 20l4-4 4 4M7 12l3-3 2 2 4-4" />
  </svg>
)

export const IconHand = (props: P) => (
  <svg {...base(props)}>
    <path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V12m0-7.5a1.5 1.5 0 0 1 3 0V12m0-5.5a1.5 1.5 0 0 1 3 0V14a7 7 0 0 1-7 7h-.5a6 6 0 0 1-5-2.7L3.2 15a1.6 1.6 0 0 1 2.6-1.8L8 15.5" />
  </svg>
)

export const IconCheck = (props: P) => (
  <svg {...base(props)}>
    <circle cx="12" cy="12" r="9" />
    <path d="m8 12.5 2.5 2.5L16 9.5" />
  </svg>
)

export const IconClock = (props: P) => (
  <svg {...base(props)}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3 2" />
  </svg>
)

export const IconCalendar = (props: P) => (
  <svg {...base(props)}>
    <rect x="3" y="5" width="18" height="16" rx="3" />
    <path d="M3 10h18M8 3v4M16 3v4" />
  </svg>
)
