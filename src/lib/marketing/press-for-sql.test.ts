import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// A manager presses for a colleague through ONE door (27 Dec 2026, mig 20261227233000): `mkt_press_for` asks Marketing · Manage, holds the
// step against whose it is, and only then notes for whom it presses — a setting of that one transaction, which everything downstream reads
// through `mkt_for_whom` alone. A second place that sets it would be a second door without the first one's questions; a second reader would
// count it for whoever `mkt_for_whom` does not. The database suite asks the same of the functions as they stand
// (tests/member-sql/validate-marketing-help.mjs); this one of every migration written after it.

const MIGRATIONS = join(process.cwd(), 'supabase/migrations')
const DOOR = '20261227233000'
const code = (sql: string) => sql.replace(/\/\*[\s\S]*?\*\//g, '').replace(/--[^\n]*/g, '')
const files = readdirSync(MIGRATIONS).filter(f => f.endsWith('.sql')).sort()
const read = (f: string) => code(readFileSync(join(MIGRATIONS, f), 'utf8').replace(/\r/g, ''))

/** Where the note is named: the function it stands in, and what is done with it. */
function named(sql: string): string[] {
  return [...sql.matchAll(/mkt\.press_for\b/g)].map(m => {
    const before = sql.slice(0, m.index)
    const fn = [...before.matchAll(/CREATE (?:OR REPLACE )?FUNCTION\s+(?:public\.)?(\w+)/gi)].at(-1)?.[1] ?? 'no function'
    const open = [...before.matchAll(/\b(set_config|current_setting)\s*\(\s*'$/gi)].at(-1)?.[1]?.toLowerCase()
    return `${fn}: ${open ?? 'named'}`
  })
}

describe('the note of whom a manager presses for', () => {
  it('is set by its door alone and read by mkt_for_whom alone', () => {
    const door = files.filter(f => f.startsWith(DOOR))
    expect(door).toHaveLength(1)
    expect([...new Set(named(read(door[0])))].sort()).toEqual(['mkt_for_whom: current_setting', 'mkt_press_for: set_config'])
  })

  it('is named by no other migration, but one that writes either of the two again', () => {
    const others = files.filter(f => !f.startsWith(DOOR)).flatMap(f => named(read(f)).map(n => `${f}: ${n}`))
    expect(others.filter(n => !/: (mkt_for_whom: current_setting|mkt_press_for: set_config)$/.test(n))).toEqual([])
  })

  it('cannot be set through a name handed in: since then every setting a function sets is named where it is set', () => {
    const open = files.filter(f => f.slice(0, 14) >= DOOR).flatMap(f => [...read(f).matchAll(/\bset_config\s*\(\s*([^,]*),/gi)].filter(m => !/^'[\w.]+'$/.test(m[1].trim())).map(m => `${f}: set_config(${m[1]}`))
    expect(open).toEqual([])
  })

  it('finds a second door where one is made', () => {
    expect(named("CREATE FUNCTION public.mkt_other()\nBEGIN PERFORM set_config('mkt.press_for', x, true);")).toEqual(['mkt_other: set_config'])
    expect(named('SET mkt.press_for = 1')).toEqual(['no function: named'])
  })
})
