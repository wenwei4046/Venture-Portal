import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'

// The database tells; no page listens to a table (2027-01-02).
//
// Supabase has two ways to be live. A page that listens to a TABLE (`postgres_changes`) has Supabase ask the database nine times a
// second whether anything changed, for as long as one such page is open anywhere: one small number in the Revenue app was 12% of
// everything the database did. A message the database SENDS (`realtime.send`, a broadcast on a private channel) costs nothing until
// there is something to say. `.claude/rules/portal-wide/speed.md` › THE DATABASE TELLS, IT IS NOT ASKED.

// Vitest runs from the repository root.
const ROOT = process.cwd()
const MIGRATIONS = join(ROOT, 'supabase/migrations')
const SINCE = '20270103010000'

const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap(e =>
  e.isDirectory() ? files(join(dir, e.name)) : /\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [join(dir, e.name)] : [])
const code = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*(\/\/|--)[^\n]*/gm, '')

/** A table taken into what Supabase asks after, nine times a second. */
const publishes = (sql: string) => /alter\s+publication\s+"?supabase_realtime"?\s+(add|set)\b/i.test(code(sql))

describe('the database tells, it is not asked', () => {
  it('no page listens to a table', () => {
    const listening = files(join(ROOT, 'src')).filter(f => /['"`]postgres_changes['"`]/.test(code(readFileSync(f, 'utf8'))))
      .map(f => relative(ROOT, f))
    expect(listening, 'let a trigger say it on a private channel (realtime.send), as crm_unread_ping() does').toEqual([])
  })

  it('no later migration publishes a table to be listened to', () => {
    expect(publishes('ALTER PUBLICATION supabase_realtime ADD TABLE public.x;')).toBe(true)
    expect(publishes('alter publication supabase_realtime drop table public.x;')).toBe(false)
    expect(publishes('-- alter publication supabase_realtime add table public.x;')).toBe(false)
    expect(readdirSync(MIGRATIONS).filter(f => f.endsWith('.sql') && f.slice(0, 14) > SINCE && publishes(readFileSync(join(MIGRATIONS, f), 'utf8')))).toEqual([])
  })
})
