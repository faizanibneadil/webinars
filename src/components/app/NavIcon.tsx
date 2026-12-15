import React from 'react'

import {
  IconBook,
  IconCalendar,
  IconChart,
  IconCompass,
  IconFilm,
  IconHome,
  IconInbox,
  IconPresent,
  IconShield,
  IconUsers,
} from '@/components/ui/icons'

import type { NavIcon as NavIconName } from './nav'

const icons: Record<NavIconName, (p: React.SVGProps<SVGSVGElement>) => React.ReactElement> = {
  home: IconHome,
  calendar: IconCalendar,
  compass: IconCompass,
  film: IconFilm,
  chart: IconChart,
  book: IconBook,
  inbox: IconInbox,
  users: IconUsers,
  shield: IconShield,
  present: IconPresent,
}

export const NavIcon = ({ name }: { name: NavIconName }) => {
  const Icon = icons[name]
  return <Icon />
}
