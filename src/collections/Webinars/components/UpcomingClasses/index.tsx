import Link from 'next/link'
import React from 'react'

import { CacheableTime } from './CacheableTime'
import type { PublicClass } from '@/utilities/findUpcomingPublicClasses'

const BROWSE = '/signup?next=/student/browse'

/** "Next live classes": real upcoming public classes, or a short empty state. */
export const UpcomingClasses = ({ classes }: { classes: PublicClass[] }) => (
  <section className="section" id="classes" aria-labelledby="classes-title">
    <div className="container lp-split">
      <div className="split-head">
        <h2 id="classes-title">Next live classes</h2>
        <p>
          {classes.length
            ? 'Classes run in the browser. Sign in a few minutes early and you will see a Join button on your dashboard.'
            : 'New classes are added every week. Create an account and they will show up on your dashboard.'}
        </p>
        <div>
          <Link className="btn btn-dark btn-lg" href={BROWSE}>
            See all classes
          </Link>
        </div>
      </div>
      {classes.length ? (
        <ul className="lp-class-list">
          {classes.map((c) => (
            <li key={c.id}>
              <Link href={BROWSE} className="lp-class-row">
                <span className="lp-class-when">
                  <span className="lp-class-day">
                    <CacheableTime iso={c.startTime} format="day" />
                  </span>{' '}
                  <span className="lp-class-date">
                    <CacheableTime iso={c.startTime} format="date" />
                  </span>
                </span>{' '}
                <span className="lp-class-what">
                  <strong>{c.title}</strong>{' '}
                  <span className="lp-class-meta">
                    <CacheableTime iso={c.startTime} format="time" />
                    {` · ${c.duration} min`}
                    {c.courseTitle ? ` · ${c.courseTitle}` : ''}
                  </span>{' '}
                  <span className="lp-class-meta">
                    {c.join === 'open'
                      ? 'Open to every student'
                      : c.courseTitle
                        ? 'Ask to join the course'
                        : 'Ask to join this class'}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <div className="lp-class-empty" aria-hidden>
          <svg viewBox="0 0 240 120" fill="none" strokeWidth="3" strokeLinecap="round">
            <rect x="6" y="6" width="228" height="108" rx="14" stroke="var(--line-strong)" />
            <path d="M6 40h228" stroke="var(--line-strong)" />
            <path d="M40 22v-8M200 22v-8" stroke="var(--line-strong)" />
            <path d="M44 74h60M44 92h36" stroke="var(--text-muted)" opacity="0.5" />
            <path d="M150 64l14 14 28-28" stroke="var(--brand)" />
          </svg>
        </div>
      )}
    </div>
  </section>
)
