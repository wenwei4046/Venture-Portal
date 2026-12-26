import { remindWords, type RemindOutcome } from '@/lib/attendance/files'
import type { AttConfig, AttRequest } from '@/lib/attendance/types'
import type { Card } from '../card'
import { change, mayDo, type PortalChange } from '../change'
import { ToolProblem, needChoice, needText, words } from '../tool'
import { list, many, plain, theOne } from './shape'

/** Attendance (2026-12-26): HR's answer to a request, and the reminder to whoever has not clocked in. */

const REQUESTS = ['/attendance/requests'] as const
const TODAY = ['/attendance/today'] as const

type Read<T> = { ok: true; data: T } | { ok: false; reason: string }
function got<T>(read: Read<T>): T {
  if (!read.ok) throw new ToolProblem(read.reason)
  return read.data
}

const load = () => Promise.all([import('@/lib/attendance/server'), import('@/lib/attendance/requests')])
/** What waits, HR's to answer — in HR's name or an upline's. */
async function waitingNow(): Promise<{ rows: AttRequest[]; config: AttConfig; kindOf: (r: AttRequest) => string; words: Awaited<ReturnType<typeof load>>[1] }> {
  const [server, said] = await load()
  const [read, all] = await Promise.all([server.loadConfig(), server.loadRequests()]), config = got(read)
  return { rows: got(all).filter(r => said.bucketOf(r) !== 'decided'), config, kindOf: r => said.kindLabel(r, config.leaveTypes), words: said }
}
/** Its own page decides a change to somebody's record: it may move a bank account, or the email they sign in with. */
function mayBeDecided(r: AttRequest): AttRequest {
  if (r.kind === 'profile') throw new ToolProblem(`${r.ref} changes ${r.who}’s own record: it is decided on Attendance › Requests.`)
  return r
}

async function notInNow(today: string): Promise<Array<{ id: string; name: string }>> {
  const [{ loadBoard }, { todayLanes }] = await Promise.all([import('@/lib/attendance/server'), import('@/lib/attendance/today')])
  const { config, month } = got(await loadBoard(today))
  const { lanes } = todayLanes({ config, month, today: config.today, now: config.now }, () => true)
  return (lanes.find(l => l.key === 'not_in')?.rows ?? []).map(r => ({ id: r.p.id, name: r.p.name }))
}

export const ATTENDANCE_CHANGES: readonly PortalChange[] = [
  change({
    area: 'HR',
    risk: 'high',
    name: 'decide_attendance_request',
    title: 'Approve or reject a request',
    about: 'Answers a leave, overtime, clock-in correction or extra manpower request that waits on Attendance.',
    also: 'approve leave reject leave overtime ot correction manpower sign off',
    pages: REQUESTS,
    may: mayDo(REQUESTS, 'attendance', 'approve'),
    input: { request: needText('Its number from leave_and_requests, or the person’s name.'), decision: needChoice('The answer.', ['approve', 'reject']), note: words('A note kept with it; needed to reject.', 500) },
    async settle(a) {
      const { rows, kindOf, words: said } = await waitingNow()
      const r = mayBeDecided(rows.find(x => plain(x.ref) === plain(a.request)) ?? theOne(a.request, rows, x => `${x.ref} ${x.who} ${kindOf(x)} ${said.whenLabel(x)}`, 'waiting request'))
      if (a.decision === 'reject' && !a.note) throw new ToolProblem('Give note: why it is rejected.')
      return { id: r.id, ref: r.ref, approve: a.decision === 'approve', note: a.note ?? '' }
    },
    async card(s): Promise<Card> {
      const { rows, config, kindOf, words: said } = await waitingNow(), r = rows.find(x => x.id === s.id)
      if (!r) throw new ToolProblem(`${s.ref} is not waiting any more.`)
      mayBeDecided(r)
      const step = said.waitingStep(r), next = r.steps.find(x => x.state === 'queued'), amount = said.amountLabel(r)
      return {
        title: `${s.approve ? 'Approve' : 'Reject'} ${r.ref}`,
        lines: [
          { label: 'Who', after: r.who }, { label: 'What', after: kindOf(r) }, { label: 'When', after: said.whenLabel(r) }, ...(amount && amount !== '—' ? [{ label: 'How much', after: amount }] : []), ...(r.reason ? [{ label: 'Reason', after: r.reason }] : []),
          ...(step?.role === 'upline' && !said.waitsAtMe(r, config) ? [{ label: 'On behalf of', after: step.approver }] : []), ...(s.note ? [{ label: 'Note', after: s.note }] : []),
        ],
        also: [s.approve && next ? `Then it waits for ${next.role === 'hr' ? 'HR' : next.approver}.` : `${r.who} is told.`],
      }
    },
    async run(s) {
      const { decideRequest } = await import('@/lib/attendance/actions')
      const r = got<{ status: string }>(await decideRequest(s.id, s.approve, s.note))
      return { said: r.status === 'pending' ? `${s.ref}: approved, and waiting for the next step.` : `${s.ref}: ${r.status}.`, path: '/attendance/requests' }
    },
  }),
  change({
    area: 'HR',
    risk: 'normal',
    name: 'remind_not_in',
    title: 'Remind who is not in yet',
    about: 'Sends the clock-in reminder to whoever has not clocked in today: everybody, or the ones named.',
    also: 'not clocked in late absent remind push notification attendance',
    pages: TODAY,
    may: mayDo(TODAY, 'attendance', 'edit'),
    input: { people: words('Only these, by name, with commas between.', 1000) },
    async settle(a, ctx) {
      const late = await notInNow(ctx.today)
      const people = a.people ? list(a.people).map(n => theOne(n, late, p => p.name, 'person not in yet')) : late
      if (!people.length) throw new ToolProblem('Everybody who clocks in today is in.')
      return { ids: [...new Set(people.map(p => p.id))], named: !!a.people }
    },
    async card(s, ctx): Promise<Card> {
      const late = (await notInNow(ctx.today)).filter(p => s.ids.includes(p.id))
      if (!late.length) throw new ToolProblem('They are all in now.')
      return { title: `Remind ${many(late.length, 'person').replace('persons', 'people')}`, lines: [{ label: 'Not in yet', after: late.map(p => p.name).join(', ') }] }
    },
    async run(s) {
      const { remindNotIn } = await import('@/lib/attendance/actions')
      // "…to everyone not in" is said of everybody, not of a few.
      const said = remindWords(got<RemindOutcome>(await remindNotIn(s.ids)))
      return { said: `${s.named ? said.replace(' to everyone not in', '') : said}.`, path: '/attendance/today' }
    },
  }),
]
