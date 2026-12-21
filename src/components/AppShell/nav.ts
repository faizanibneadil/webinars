/**
 * Role navigation for the app shell (sidebar on desktop, bottom tab bar below 1024 px).
 * Plain data so server and client components can both read it.
 */

export type NavIcon =
  | 'home'
  | 'calendar'
  | 'compass'
  | 'film'
  | 'chart'
  | 'book'
  | 'inbox'
  | 'users'
  | 'shield'
  | 'present'

export type BadgeKey = 'teacherRequests' | 'enrollmentRequests'
export type Badges = Partial<Record<BadgeKey, number>>
export type NavRole = 'student' | 'teacher' | 'admin'

export type NavItem = {
  href: string
  /** Sidebar label */
  label: string
  /** Bottom tab bar label (short); defaults to label */
  short?: string
  /** Title in the mobile top bar; defaults to label */
  title?: string
  icon: NavIcon
  /** Active only on this exact path (otherwise also on sub-paths) */
  exact?: boolean
  /** Other path prefixes that mark this item active */
  also?: string[]
  badge?: BadgeKey
}

export type NavGroup = { label?: string; items: NavItem[] }

const student: NavItem[] = [
  { href: '/student', label: 'Overview', short: 'Home', icon: 'home', exact: true },
  { href: '/student/classes', label: 'My classes', short: 'Classes', icon: 'calendar' },
  { href: '/student/browse', label: 'Browse', icon: 'compass', also: ['/student/courses'] },
  { href: '/student/recordings', label: 'Recordings', icon: 'film' },
  { href: '/student/attendance', label: 'Attendance', icon: 'chart' },
]

const teacher: NavItem[] = [
  {
    href: '/teacher',
    label: 'Overview',
    short: 'Home',
    title: 'Teaching',
    icon: 'home',
    exact: true,
  },
  { href: '/teacher/classes', label: 'Classes', icon: 'calendar' },
  { href: '/teacher/courses', label: 'Courses', icon: 'book' },
  { href: '/teacher/requests', label: 'Requests', icon: 'inbox', badge: 'enrollmentRequests' },
]

const admin: NavItem[] = [
  { href: '/manage', label: 'Overview', short: 'Home', title: 'Admin', icon: 'chart', exact: true },
  {
    href: '/manage/teachers',
    label: 'Teacher requests',
    short: 'Requests',
    icon: 'shield',
    badge: 'teacherRequests',
  },
  { href: '/manage/people', label: 'People', icon: 'users' },
]

/** Sidebar groups. Admins see an "Admin" group and a "Teaching" group. */
export function sidebarFor(role: NavRole): NavGroup[] {
  if (role === 'admin') {
    return [
      { label: 'Admin', items: admin },
      { label: 'Teaching', items: teacher },
    ]
  }
  if (role === 'teacher') return [{ items: teacher }]
  return [{ items: student }]
}

/** Bottom tab bar items (4-5). An admin on /teacher pages gets the teacher set plus "Admin". */
export function bottomNavFor(role: NavRole, path: string): NavItem[] {
  if (role === 'admin') {
    if (path.startsWith('/teacher')) {
      return [...teacher, { href: '/manage', label: 'Admin', icon: 'shield', also: ['/manage'] }]
    }
    return [...admin, { href: '/teacher', label: 'Teaching', icon: 'present', also: ['/teacher'] }]
  }
  if (role === 'teacher') return teacher
  return student
}

export function isActive(item: Pick<NavItem, 'href' | 'exact' | 'also'>, path: string): boolean {
  const under = (base: string) => path === base || path.startsWith(`${base}/`)
  if (item.exact ? path === item.href : under(item.href)) return true
  return item.also?.some(under) ?? false
}

/** Title for the mobile top bar: the most specific nav item that matches the path. */
export function titleFor(role: NavRole, path: string): string | undefined {
  const all = sidebarFor(role).flatMap((g) => g.items)
  let best: NavItem | undefined
  for (const item of all) {
    if (!isActive({ ...item, exact: false }, path)) continue
    if (!best || item.href.length > best.href.length) best = item
  }
  return best ? (best.title ?? best.label) : undefined
}

/** Tooltip for the icon rail: overview links say which area they open. */
export const tooltipFor = (item: NavItem, group?: string): string =>
  group && item.exact ? `${group} overview` : item.label
