'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import React from 'react'

import { isActive } from './nav'

type Props = {
  href: string
  exact?: boolean
  also?: string[]
  className?: string
  title?: string
  children: React.ReactNode
}

/** Nav link that marks itself aria-current="page" when the path matches. */
export function NavLink({ href, exact, also, className, title, children }: Props) {
  const path = usePathname() || ''
  const active = isActive({ href, exact, also }, path)
  return (
    <Link
      href={href}
      className={className}
      title={title}
      aria-current={active ? 'page' : undefined}
    >
      {children}
    </Link>
  )
}
