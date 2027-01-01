import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'

// The five-minute jobs each start in a minute of their own (2027-01-02, PR 4 of the database's lightening): three of them started on the
// same second, and what slowed the portal was never the day's work but many things at once.

const { crons } = JSON.parse(readFileSync(join(process.cwd(), 'vercel.json'), 'utf8')) as { crons: { path: string; schedule: string }[] }
/** "*\/5" → 0, "2-59/5" → 2; null for a job that runs at another pace. */
const minuteOf = (schedule: string) => { const m = /^(?:\*|(\d)-59)\/5 \* \* \* \*$/.exec(schedule); return m ? Number(m[1] ?? 0) : null }

it('no two five-minute jobs start together', () => {
  const minutes = crons.map(c => minuteOf(c.schedule)).filter(m => m !== null)
  expect(minutes).toHaveLength(5)
  expect(new Set(minutes).size).toBe(minutes.length)
})

it('a follow-up goes on the minute it is set for: its job is the one on the fives', () => {
  expect(crons.find(c => c.path === '/api/lead-follow-up')?.schedule).toBe('*/5 * * * *')
})
