import fs from 'fs'
import path from 'path'
import { describe, expect, it } from 'vitest'

// Guards the folder layout described in CLAUDE.md, so code does not drift back into the old
// type-named folders (components/teacher, src/realtime...).
const src = path.resolve(__dirname, '../../src')
const dirs = (dir: string) =>
  fs.existsSync(dir)
    ? fs
        .readdirSync(dir, { withFileTypes: true })
        .filter((d) => d.isDirectory())
        .map((d) => d.name)
    : []

describe('folder layout', () => {
  it('has no old folders left', () => {
    const old = [
      'realtime',
      ...['actions', 'admin', 'app', 'auth', 'live', 'site', 'student', 'teacher'].map(
        (d) => `components/${d}`,
      ),
    ]
    expect(old.filter((d) => fs.existsSync(path.join(src, d)))).toEqual([])
  })

  it('keeps every shared component in its own PascalCase folder with an index.tsx', () => {
    const bad = dirs(path.join(src, 'components'))
      .filter((d) => d !== 'ui')
      .filter(
        (d) =>
          !/^[A-Z][A-Za-z]+$/.test(d) ||
          !fs.existsSync(path.join(src, 'components', d, 'index.tsx')),
      )
    expect(bad).toEqual([])
  })

  it('keeps every collection component in its own folder with an index.tsx', () => {
    const bad = dirs(path.join(src, 'collections')).flatMap((c) => {
      const base = path.join(src, 'collections', c, 'components')
      return dirs(base)
        .filter(
          (d) => !/^[A-Z][A-Za-z]+$/.test(d) || !fs.existsSync(path.join(base, d, 'index.tsx')),
        )
        .map((d) => `${c}/${d}`)
    })
    expect(bad).toEqual([])
  })

  it('names every utility file after the function it exports', () => {
    const bad = fs.readdirSync(path.join(src, 'utilities')).filter((file) => {
      const name = file.replace(/\.tsx?$/, '')
      const text = fs.readFileSync(path.join(src, 'utilities', file), 'utf8')
      return !new RegExp(`export (async )?(const|function|class) ${name}\\b`).test(text)
    })
    expect(bad).toEqual([])
  })
})
