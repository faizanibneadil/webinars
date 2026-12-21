import fs from 'fs'
import path from 'path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

// Guards the Tailwind + shadcn/ui setup: the old global CSS must stay below Tailwind's
// utilities and above its reset, so old pages keep their look and new components win.
const frontend = path.resolve(__dirname, '../../src/app/(frontend)')
const entry = fs.readFileSync(path.join(frontend, 'styles.css'), 'utf8')

describe('styling setup', () => {
  it('orders the layers reset < legacy < utilities', () => {
    expect(entry).toMatch(/@layer theme, base, legacy, components, utilities;/)
  })

  it('puts every old partial in the legacy layer', () => {
    const partials = fs
      .readdirSync(path.join(frontend, 'styles'))
      .filter((f) => f.endsWith('.css') && f !== 'theme.css')
    const unlayered = partials.filter(
      (f) => !entry.includes(`@import './styles/${f}' layer(legacy);`),
    )
    expect(unlayered).toEqual([])
  })

  it('keeps form placeholders at the browser grey, not the reset\'s faded text colour', () => {
    const base = fs.readFileSync(path.join(frontend, 'styles/base.css'), 'utf8')
    expect(base).toMatch(/::placeholder\s*\{\s*color: #757575;/)
  })

  it('has no shadcn file that clashes with another by letter case (macOS, Windows)', () => {
    const files = fs.readdirSync(path.resolve(__dirname, '../../src/components/ui'))
    const lower = files.map((f) => f.toLowerCase())
    expect(lower.filter((f, i) => lower.indexOf(f) !== i)).toEqual([])
  })

  it('cn lets a later Tailwind class win', () => {
    expect(cn('px-2 text-sm', false && 'hidden', 'px-4')).toBe('text-sm px-4')
  })

  it('renders a shadcn button with its variant classes', () => {
    const html = renderToStaticMarkup(
      createElement(Button, { variant: 'outline', size: 'sm' }, 'Save'),
    )
    expect(html).toContain('data-slot="button"')
    expect(html).toContain('border bg-background')
    expect(html).toContain('h-7')
    expect(html).toContain('>Save</button>')
  })
})
