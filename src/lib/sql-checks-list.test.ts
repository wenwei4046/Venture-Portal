import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

// 28 Dec 2026: two checks were deleted with the old My Space, and a merge put their names back into the list. CI stopped at each of them, and
// the fifty-one that stood after them in their shares were not run for three landings.
it('the database checks on the list are the ones there are, each once', () => {
  const dir = 'tests/member-sql'
  const { scripts } = JSON.parse(readFileSync(`${dir}/package.json`, 'utf8')) as { scripts: Record<string, string> }
  const named = (line: string) => [...line.matchAll(/node ([\w.-]+\.mjs)/g)].map(m => m[1])
  const run = named(scripts.test)
  expect(Object.values(scripts).flatMap(named).filter(f => !existsSync(`${dir}/${f}`))).toEqual([])
  expect(readdirSync(dir).filter(f => /^validate-.*\.mjs$/.test(f) && !run.includes(f))).toEqual([])
  expect(run.filter((f, i) => run.indexOf(f) !== i)).toEqual([])
})
