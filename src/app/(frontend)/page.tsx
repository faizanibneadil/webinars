import type { Metadata } from 'next'
import Link from 'next/link'
import React from 'react'

import { ClassroomPreview } from '@/components/ClassroomPreview'
import { Faq, faq } from '@/components/Faq'
import { LiveRoomShowcase } from '@/components/LiveRoomShowcase'
import { Shot } from '@/components/Shot'
import { SiteFooter } from '@/components/SiteFooter'
import { SiteHeader } from '@/components/SiteHeader'
import { TeachSection } from '@/components/TeachSection'
import { UpcomingClasses } from '@/collections/Webinars/components/UpcomingClasses'
import { site, withTeacher } from '@/lib/site'
import type { LandingData } from '@/utilities/getLandingData'
import { getLandingData } from '@/utilities/getLandingData'

// Static page, rebuilt at most every 5 minutes (and when a class or course changes, through
// the `landing` cache tag). No session lookup: the same HTML for every visitor.
export const revalidate = 300

const title = site.teacherName
  ? `Free live online classes with ${site.teacherName}`
  : 'Free live online classes'

export const metadata: Metadata = {
  title: { absolute: `${title} | ${site.name}` },
  description: site.description,
  alternates: { canonical: '/' },
  openGraph: {
    type: 'website',
    url: '/',
    siteName: site.name,
    locale: 'en',
    title,
    description: site.description,
  },
  twitter: { card: 'summary_large_image', title, description: site.description },
}

const SIGNUP = '/signup'

const jsonLd = ({ classes }: LandingData) => [
  {
    '@context': 'https://schema.org',
    '@type': 'EducationalOrganization',
    name: site.name,
    url: site.url,
    logo: `${site.url}/landing/logo.png`,
    description: site.description,
    isAccessibleForFree: true,
  },
  {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faq.map(({ q, a }) => ({
      '@type': 'Question',
      name: q,
      acceptedAnswer: { '@type': 'Answer', text: a },
    })),
  },
  ...classes.map((c) => ({
    '@context': 'https://schema.org',
    '@type': 'Event',
    name: c.title,
    startDate: c.startTime,
    endDate: new Date(new Date(c.startTime).getTime() + c.duration * 60_000).toISOString(),
    eventAttendanceMode: 'https://schema.org/OnlineEventAttendanceMode',
    eventStatus: 'https://schema.org/EventScheduled',
    isAccessibleForFree: true,
    location: { '@type': 'VirtualLocation', url: `${site.url}/signup` },
    organizer: { '@type': 'EducationalOrganization', name: site.name, url: site.url },
  })),
]

export default async function HomePage() {
  const data = await getLandingData()
  const sub = `Learn ${site.subjects ? `${site.subjects} ` : ''}live ${withTeacher()}. Raise your hand, ask in chat, follow the whiteboard, and rewatch any class you missed.`

  return (
    <>
      <script
        type="application/ld+json"
        // JSON-LD: escape "<" so the text can never close the script tag
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(jsonLd(data)).replace(/</g, '\\u003c'),
        }}
      />
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <SiteHeader />
      <main id="main">
        <section className="hero on-board" aria-labelledby="hero-title">
          <div className="container hero-copy">
            <h1 id="hero-title">
              Free live classes you can join <span className="hl">from your phone</span>
            </h1>
            <p className="hero-sub">{sub}</p>
            <div className="cta-with-note">
              <Link className="btn btn-primary btn-xl" href={SIGNUP}>
                Create a free student account
              </Link>
              <p className="note">No fees, no ads, nothing to install.</p>
            </div>
          </div>
          <div className="container hero-stage">
            <ClassroomPreview />
          </div>
        </section>

        <UpcomingClasses classes={data.classes} />

        <LiveRoomShowcase />

        <section className="section recordings" aria-labelledby="rec-title">
          <div className="container rec-split">
            <div className="split-head">
              <h2 id="rec-title">Missed a class? Watch it again</h2>
              <p>
                Classes are recorded. When the teacher shares a recording, it appears in your
                Recordings page, ready to watch on any device, as many times as you need.
              </p>
              <p>
                Recordings stay private to students of that class. They are never posted publicly.
              </p>
            </div>
            <Shot
              className="shot shot-rec"
              desktop={{ src: '/landing/recordings-desktop', width: 1040, height: 400 }}
              phone={{ src: '/landing/recordings-phone', width: 780, height: 660 }}
              alt="The Recordings page: past classes with their date and length, each with a Watch link"
            />
          </div>
        </section>

        <section className="section section-tint" id="courses" aria-labelledby="courses-title">
          <div className="container">
            <div className="courses-head">
              <h2 id="courses-title">Join a full course or a single class</h2>
              <p>
                Some classes stand alone. Others belong to a course, so you enroll once and every
                class in it appears on your dashboard.
              </p>
            </div>
            <div className="join-modes">
              <div>
                <h3>Open classes</h3>
                <p>Anyone with a student account can join.</p>
              </div>
              <div>
                <h3>Approval classes</h3>
                <p>
                  You ask to join and the teacher approves you. You get access to every class in the
                  course.
                </p>
              </div>
            </div>
            {data.courses.length ? (
              <ul className="course-list" aria-label="Courses you can join">
                {data.courses.map((c) => (
                  <li key={c.id}>
                    <strong>{c.title}</strong>
                    <span>
                      {c.classCount} {c.classCount === 1 ? 'class' : 'classes'} ·{' '}
                      {c.join === 'open' ? 'Open' : 'Ask to join'}
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
            <div className="section-cta">
              <Link className="btn btn-dark btn-lg" href="/student/browse">
                Browse courses
              </Link>
            </div>
          </div>
        </section>

        <section className="section on-board" id="how-it-works" aria-labelledby="steps-title">
          <div className="container">
            <h2 id="steps-title" className="steps-title">
              From sign up to your first class
            </h2>
            <ol className="steps">
              <li>
                <h3>Create your account.</h3>
                <p>Sign up for free. Students can start right away.</p>
              </li>
              <li>
                <h3>Pick your classes.</h3>
                <p>Join open classes, or ask to join a course.</p>
              </li>
              <li>
                <h3>Join at class time.</h3>
                <p>
                  Open your dashboard, press Join, and you are in. When a class takes attendance,
                  yours is saved automatically.
                </p>
              </li>
            </ol>
          </div>
        </section>

        <TeachSection />

        <Faq />

        <section className="final-cta on-board" aria-labelledby="final-title">
          <div className="container">
            <h2 id="final-title">
              Your next class <span className="cta-highlight">starts soon</span>
            </h2>
            <p>Create a free account to see the schedule and join live.</p>
            <Link className="btn btn-primary btn-xl" href={SIGNUP}>
              Create a free student account
            </Link>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  )
}
