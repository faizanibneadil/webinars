import type { Metadata } from 'next'
import Link from 'next/link'
import React from 'react'

import { AutoSubmitSelect } from '@/components/AutoSubmitSelect'
import { EmptyState } from '@/components/ui/EmptyState'
import { IconCourse, IconLive, IconSearch } from '@/components/ui/icons'
import { PageHeader } from '@/components/ui/PageHeader'
import { PageTabs } from '@/components/PageTabs'
import { getMyEnrollments } from '@/utilities/getMyEnrollments'
import { enrollState } from '@/utilities/enrollState'
import { isUpcoming } from '@/utilities/isUpcoming'
import { upcomingWhere } from '@/utilities/upcomingWhere'
import { searchWhere } from '@/utilities/searchWhere'
import { matchesSearch } from '@/utilities/matchesSearch'
import { findClasses } from '@/utilities/findClasses'
import { findCourses } from '@/utilities/findCourses'
import { getPayloadClient } from '@/utilities/getPayloadClient'
import { parseRelId } from '@/utilities/parseRelId'
import { getPeople } from '@/utilities/getPeople'
import { personLabel } from '@/utilities/personLabel'
import { requireStudent } from '@/utilities/requireStudent'
import { ClassCard } from '@/collections/Webinars/components/ClassCard'
import { CourseCard } from '@/collections/Courses/components/CourseCard'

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
    const people = await getPeople(classes.map((x) => parseRelId(x.w.host)))
    content = classes.length ? (
      <ul className="bcards">
        {classes.map(({ w, state }) => (
          <ClassCard
            key={w.id}
            webinar={w}
            state={state}
            teacher={personLabel(people.get(parseRelId(w.host) ?? -1))}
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
      getPeople(courses.map((x) => parseRelId(x.c.teacher))),
      ids.length
        ? findClasses(payload, user, {
            where: { and: [{ course: { in: ids } }, upcomingWhere()] },
            limit: 500,
          })
        : Promise.resolve([]),
    ])
    const perCourse = new Map<number, number>()
    for (const w of upcoming.filter(isUpcoming)) {
      const id = parseRelId(w.course)
      if (id) perCourse.set(id, (perCourse.get(id) ?? 0) + 1)
    }
    content = courses.length ? (
      <ul className="bcards">
        {courses.map(({ c, state }) => (
          <CourseCard
            key={c.id}
            course={c}
            state={state}
            classes={perCourse.get(c.id) ?? 0}
            teacher={personLabel(people.get(parseRelId(c.teacher) ?? -1))}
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
      <PageHeader title="Browse" />

      <PageTabs
        label="Classes or courses"
        items={[
          { href: tabHref('classes'), label: 'Classes', current: type === 'classes' },
          { href: tabHref('courses'), label: 'Courses', current: type === 'courses' },
        ]}
      />

      <form className="toolbar browse-toolbar" action="/student/browse" method="get" role="search">
        {type === 'courses' ? <input type="hidden" name="type" value="courses" /> : null}
        <div className="search">
          <IconSearch />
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
            placeholder={type === 'courses' ? 'Search courses' : 'Search classes'}
          />
        </div>
        <label className="sr-only" htmlFor="browse-access">
          Who can join
        </label>
        <AutoSubmitSelect id="browse-access" name="access" defaultValue={access}>
          <option value="any">Everything</option>
          <option value="open">Open to me</option>
          <option value="approval">Needs approval</option>
        </AutoSubmitSelect>
        {filtered ? (
          <p className="toolbar-note">
            {count === 1 ? '1 result' : `${count} results`}.{' '}
            <Link
              className="link"
              href={type === 'courses' ? '/student/browse?type=courses' : '/student/browse'}
            >
              Clear
            </Link>
          </p>
        ) : null}
      </form>

      {content ?? (
        <EmptyState
          icon={type === 'courses' ? <IconCourse /> : <IconLive />}
          title={
            filtered
              ? 'Nothing matches your search'
              : type === 'courses'
                ? 'No courses yet'
                : 'No upcoming classes yet'
          }
        >
          {filtered
            ? 'Try other words, or show everything.'
            : 'When teachers schedule classes you can join, they show up here.'}
        </EmptyState>
      )}
    </>
  )
}
