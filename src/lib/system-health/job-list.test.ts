import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { JOBS, jobOf, PACES, stepOf, type Job } from './job-list'

// vercel.json says which jobs there are, and each route which steps it has. A job or a step that nobody put on the list would fail
// unseen, as all of them did until 2 January 2027.

const read = (file: string) => readFileSync(join(process.cwd(), file), 'utf8').replaceAll('\r\n', '\n')
const jobs = Object.entries(JOBS) as [string, Job][]
/** Minutes from one run to the next. A schedule of another shape is not guessed at: teach it here. */
function paceOf(schedule: string): number {
  if (/^(\*|\d-59)\/5 \* \* \* \*$/.test(schedule)) return 5
  if (/^\d+ \* \* \* \*$/.test(schedule)) return 60
  throw new Error(`What is the pace of ${schedule}?`)
}

describe('the list of the portal’s own jobs', () => {
  it('has every cron of vercel.json at its pace, and nothing else', () => {
    const { crons } = JSON.parse(read('vercel.json')) as { crons: { path: string; schedule: string }[] }
    expect(Object.fromEntries(jobs.map(([, j]) => [j.path, j.every]))).toEqual(Object.fromEntries(crons.map(c => [c.path, paceOf(c.schedule)])))
    expect(PACES).toEqual(Object.fromEntries(jobs.map(([key, j]) => [key, j.every])))
  })

  it.each(jobs)('%s tells of each of its steps, and says so last, whatever became of it', (key, job) => {
    const route = read(`src/app${job.path}/route.ts`)
    expect(route.match(/\bbegin\('([^']+)'\)/)?.[1]).toBe(key)
    expect([...new Set([...route.matchAll(/\brun\.(?:step|say)\('([^']+)'/g)].map(m => m[1]))].sort()).toEqual(Object.keys(job.steps).sort())
    // What gives up without a word is heard under the name of the step it is.
    for (const [, step] of route.matchAll(/\brun\.wrong\('([^']+)'\)/g)) expect(Object.keys(job.steps)).toContain(step)
    expect(route.match(/\brun\.done\(\)/g)).toHaveLength(1)
    // In a `finally`, but for the one whose only step never throws. The hourly one waits there for its look at the connections too.
    if (key !== 'push') expect(route).toMatch(/\} finally \{\n\s*await (run\.done\(\)|Promise\.all\(\[run\.done\(\), connections\]\))\n\s*\}\n\}\s*$/)
    // And nobody but Vercel's own clock makes it say anything.
    expect(route.indexOf("begin('")).toBeGreaterThan(route.indexOf('status: 401'))
  })

  it('has names the watch takes, and words for each', () => {
    for (const [key, job] of jobs) {
      for (const name of [key, ...Object.keys(job.steps)]) expect(name).toMatch(/^[a-z][a-z0-9-]{0,39}$/)
      for (const words of [job.affects, ...Object.values(job.steps).map(s => s.affects)]) expect(words).toMatch(/^[A-Z].*\.$/)
      for (const step of Object.values(job.steps)) expect([step.name, step.zh].every(Boolean)).toBe(true)
    }
  })

  it('knows nothing by a name that is not one of its own', () => {
    expect([jobOf('push')?.name, stepOf('push', 'send')?.name]).toEqual(['Phone notifications', 'Phone notifications'])
    expect([jobOf('gone'), jobOf('constructor'), stepOf('gone', 'send'), stepOf('push', 'gone'), stepOf('push', 'toString')]).toEqual([undefined, undefined, undefined, undefined, undefined])
  })
})
