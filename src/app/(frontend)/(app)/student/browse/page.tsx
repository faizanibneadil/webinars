import type { Metadata } from 'next'
import Link from 'next/link'
import React from 'react'

import { ClassCard, CourseCard } from '@/components/student/parts'
import { IconCourse, IconLive } from '@/components/ui/icons'
import { getPayloadClient, requireStudent } from '@/lib/student'
import {
  enrollState,
  findClasses,
  findCourses,
  getMyEnrollments,
  isUpcoming,
  matchesSearch,
  searchWhere,
  upcomingWhere,
} from '@/lib/studentData'
import { getPeople, personLabel, relId } from '@/lib/teacher'

export const metadata: Metadata = { title: 'Browse classes' }
export const dynamic = 'force-dynamic'

type Search = { type?: string; q?: string; access?: string }

const isOpen = (s: ReturnType<typeof enrollState>) =>
  s === null || (s !== 'none' && s.status === 'approved')

export default async function BrowsePage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams
  const type = sp.type === 'courses' ? 'courses' : 'classes'
  const q = (sp.q ?? '').trim().slice(0, 100)
  const access = sp.access === 'open' || sp.access === 'approval' ? sp.access : 'any'

  const params = new URLSearchParams()
  if (type === 'courses') params.set('type', 'courses')
  if (q) params.set('q', q)
  if (access !== 'any') params.set('access', access)
  const self = `/student/browse${params.size ? `?${params}` : ''}`
  const user = await requireStudent(self)

  const payload = await getPayloadClient()
  // Loads alongside the class/course list below
  const minePromise = getMyEnrollments(payload, user)
  const keep = (s: ReturnType<typeof enrollState>) =>
    access === 'any' || (access === 'open' ? isOpen(s) : !isOpen(s))

  let content: React.ReactNode
  let count = 0
  if (type === 'classes') {
    const [found, mine] = await Promise.all([
      findClasses(payload, user, {
        where: {
          and: [upcomingWhere(), searchWhere(q, ['title', 'topic', 'description'])].filter(
            Boolean,
          ) as never,
        },
      }),
      minePromise,
    ])
    const classes = found
      .filter((w) => isUpcoming(w) && matchesSearch(w, q, ['title', 'topic', 'description']))
      .map((w) => ({ w, state: enrollState('webinar', w, mine) }))
      .filter((x) => keep(x.state))
    count = classes.length
    const people = await getPeople(classes.map((x) => relId(x.w.host)))
    content = classes.length ? (
      <ul className="cards">
        {classes.map(({ w, state }) => (
          <ClassCard
            key={w.id}
            webinar={w}
            state={state}
            teacher={personLabel(people.get(relId(w.host) ?? -1))}
          />
        ))}
      </ul>
    ) : null
  } else {
    const [found, mine] = await Promise.all([
      findCourses(payload, user, {
        where: searchWhere(q, ['title', 'description']),
      }),
      minePromise,
    ])
    const courses = found
      .filter((c) => matchesSearch(c, q, ['title', 'description']))
      .map((c) => ({ c, state: enrollState('course', c, mine) }))
      .filter((x) => keep(x.state))
    count = courses.length
    const ids = courses.map((x) => x.c.id)
    const [people, upcoming] = await Promise.all([
      getPeople(courses.map((x) => relId(x.c.teacher))),
      ids.length
        ? findClasses(payload, user, {
            where: { and: [{ course: { in: ids } }, upcomingWhere()] },
            limit: 500,
          })
        : Promise.resolve([]),
    ])
    const perCourse = new Map<number, number>()
    for (const w of upcoming.filter(isUpcoming)) {
      const id = relId(w.course)
      if (id) perCourse.set(id, (perCourse.get(id) ?? 0) + 1)
    }
    content = courses.length ? (
      <ul className="cards">
        {courses.map(({ c, state }) => (
          <CourseCard
            key={c.id}
            course={c}
            state={state}
            classes={perCourse.get(c.id) ?? 0}
            teacher={personLabel(people.get(relId(c.teacher) ?? -1))}
          />
        ))}
      </ul>
    ) : null
  }

  const tabHref = (t: string) => {
    const p = new URLSearchParams(params)
    if (t === 'courses') p.set('type', 'courses')
    else p.delete('type')
    return `/student/browse${p.size ? `?${p}` : ''}`
  }
  const filtered = Boolean(q) || access !== 'any'

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Browse</h1>
          <p>Upcoming classes and courses you can join, or ask your teacher to join.</p>
        </div>
      </div>

      <div className="browse-bar">
        <nav className="tabs" aria-label="Classes or courses">
          <Link href={tabHref('classes')} aria-current={type === 'classes' ? 'page' : undefined}>
            Classes
          </Link>
          <Link href={tabHref('courses')} aria-current={type === 'courses' ? 'page' : undefined}>
            Courses
          </Link>
        </nav>
        <form className="filters" action="/student/browse" method="get" role="search">
          {type === 'courses' ? <input type="hidden" name="type" value="courses" /> : null}
          <label className="sr-only" htmlFor="browse-q">
            Search
          </label>
          <input
            id="browse-q"
            className="input"
            type="search"
            name="q"
            defaultValue={q}
            maxLength={100}
            placeholder={type === 'courses' ? 'Search courses' : 'Search classes or topics'}
          />
          <label className="sr-only" htmlFor="browse-access">
            Who can join
          </label>
          <select id="browse-access" className="input" name="access" defaultValue={access}>
            <option value="any">Everything</option>
            <option value="open">Open to me</option>
            <option value="approval">Needs approval</option>
          </select>
          <button type="submit" className="btn btn-dark">
            Search
          </button>
        </form>
      </div>

      {filtered ? (
        <p className="muted small" style={{ marginBottom: '1rem' }}>
          {count === 1 ? '1 result' : `${count} results`}.{' '}
          <Link
            className="link"
            href={type === 'courses' ? '/student/browse?type=courses' : '/student/browse'}
          >
            Clear filters
          </Link>
        </p>
      ) : null}

      {content ?? (
        <section className="panel empty">
          {type === 'courses' ? <IconCourse /> : <IconLive />}
          <h2 style={{ fontSize: '1.25rem' }}>
            {filtered
              ? 'Nothing matches your search'
              : type === 'courses'
                ? 'No courses yet'
                : 'No upcoming classes yet'}
          </h2>
          <p>
            {filtered
              ? 'Try other words, or show everything.'
              : 'When teachers schedule classes you can join, they show up here.'}
          </p>
        </section>
      )}
    </>
  )
}
