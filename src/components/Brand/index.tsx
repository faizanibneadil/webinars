import Link from 'next/link'
import React from 'react'

import { site } from '@/lib/site'

import { BrandMark } from '@/components/ui/icons'

export const Brand = ({ href = '/', className = '' }: { href?: string; className?: string }) => (
  <Link href={href} className={`brand ${className}`}>
    <BrandMark />
    <span>{site.name}</span>
  </Link>
)
