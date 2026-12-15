import Link from 'next/link'
import React from 'react'

import { AudienceSwitch } from '@/components/site/AudienceSwitch'
import { ClassroomPreview } from '@/components/site/ClassroomPreview'
import { SiteFooter } from '@/components/site/SiteFooter'
import { SiteHeader } from '@/components/site/SiteHeader'
import {
  IconBoard,
  IconCalendar,
  IconCourse,
  IconHand,
  IconLive,
  IconRecording,
} from '@/components/ui/icons'
import { getSessionUser, homePathFor } from '@/lib/session'

export const dynamic = 'force-dynamic'

const features = [
  {
    icon: IconLive,
    title: 'Live classes in the browser',
    text: 'Teach face to face with video, audio and screen sharing. Students join from a phone or laptop without installing anything.',
  },
  {
    icon: IconBoard,
    title: 'A whiteboard everyone can see',
    text: 'Explain on a shared whiteboard while you talk, just like in a classroom.',
  },
  {
    icon: IconHand,
    title: 'Questions without the chaos',
    text: 'Students stay muted and raise a hand. You choose who speaks, and chat keeps quick questions flowing.',
  },
  {
    icon: IconRecording,
    title: 'Recordings you control',
    text: 'Classes can record automatically. You decide which recordings students can watch, and they stay private.',
  },
  {
    icon: IconCourse,
    title: 'Courses or single classes',
    text: 'Group many classes into a course, or run a one-off session. Students enroll once and see every class.',
  },
]

export default async function HomePage() {
  const user = await getSessionUser()
  const dashboardHref = user ? homePathFor(user) : null
  const ctaHref = dashboardHref ?? '/signup'

  return (
    <>
      <SiteHeader dashboardHref={dashboardHref} />
      <main>
        <section className="hero on-board">
          <div className="container hero-copy">
            <h1 className="rise">
              Your classroom, <span className="hl">live</span> online
            </h1>
            <p className="hero-sub rise rise-2">
              Teach live classes with a whiteboard, raised hands and chat. Every class can be
              recorded for students who want to watch again.
            </p>
            <div className="rise rise-3">
              <Link className="btn btn-primary btn-lg btn-pill" href={ctaHref}>
                {dashboardHref ? 'Go to my dashboard' : 'Create your free account'}
              </Link>
            </div>
          </div>
          <div className="container hero-stage rise rise-4">
            <ClassroomPreview />
          </div>
        </section>

        <section className="section" id="features">
          <div className="container features">
            <div className="features-aside">
              <h2>Everything a real class needs, nothing you have to pay for</h2>
              <p>
                Built for one teacher and their students. No payments, no ads, and no extra apps to
                install.
              </p>
              <div>
                <Link className="btn btn-dark btn-lg btn-pill" href={ctaHref}>
                  {dashboardHref ? 'Open my dashboard' : 'Get started'}
                </Link>
              </div>
            </div>
            <ul className="feature-list">
              {features.map(({ icon: Icon, title, text }) => (
                <li key={title}>
                  <span className="feature-icon">
                    <Icon />
                  </span>
                  <div>
                    <h3>{title}</h3>
                    <p>{text}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="section on-board" id="how-it-works">
          <div className="container">
            <div className="section-head">
              <h2>From sign up to your first class</h2>
              <p>Three steps, the same for every class you teach.</p>
            </div>
            <ol className="steps">
              <li>
                <h3>Create an account</h3>
                <p>
                  Sign up as a student, or as a teacher. Teacher accounts are checked and approved
                  by the admin first.
                </p>
              </li>
              <li>
                <h3>Plan your classes</h3>
                <p>
                  Teachers create a course or a single class, set the time, and choose which
                  students can join.
                </p>
              </li>
              <li>
                <h3>Go live and record</h3>
                <p>
                  Students join from their dashboard at class time, and the recording is ready
                  afterwards for anyone you allow.
                </p>
              </li>
            </ol>
          </div>
        </section>

        <section className="section section-tint">
          <div className="container audience">
            <AudienceSwitch />
            <div className="panel" aria-hidden style={{ boxShadow: 'var(--shadow)' }}>
              <div className="stack">
                <h3 style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <IconCalendar width={22} height={22} /> This week
                </h3>
                {[
                  ['Mon', '7:00 PM', 'Algebra basics, class 4', 'Join now'],
                  ['Wed', '7:00 PM', 'Algebra basics, class 5', 'Upcoming'],
                  ['Sat', '11:00 AM', 'Exam prep Q and A', 'Upcoming'],
                ].map(([day, time, title, state], i) => (
                  <div
                    key={title}
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '64px 1fr auto',
                      gap: '1rem',
                      alignItems: 'center',
                      paddingTop: '1rem',
                      borderTop: '1px solid var(--line)',
                    }}
                  >
                    <div>
                      <strong>{day}</strong>
                      <div className="small muted">{time}</div>
                    </div>
                    <div>{title}</div>
                    <span
                      className={i === 0 ? 'btn btn-primary btn-sm btn-pill' : 'small muted'}
                      style={i === 0 ? { pointerEvents: 'none' } : undefined}
                    >
                      {state}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section className="cta-band">
          <div className="container">
            <h2>Start teaching your next class here</h2>
            <p>Free for students and teachers. Set up takes about a minute.</p>
            <Link className="btn btn-dark btn-lg btn-pill" href={ctaHref}>
              {dashboardHref ? 'Go to my dashboard' : 'Create your free account'}
            </Link>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  )
}
