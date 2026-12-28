import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import type { User } from '@/types'
import { requirePage, requirePermission } from '@/lib/auth'
import { MKT_SPACE_COOKIE } from '@/lib/marketing-view'
import { readWindow } from '@/lib/marketing/calendar'
import { LOBBY } from '@/lib/marketing/chat'
import { minutesPicks } from '@/lib/marketing/minutes-list'
import { HELP } from '@/lib/marketing/help'
import { readOwnName } from '@/lib/marketing/own-name'
import { readBoard, readCampaigns, readLobby, readMinutesList, readSpaceWork } from '@/lib/marketing/server'
import { calledName, personHue } from '@/lib/marketing/shell'
import { NO_WORK, pressedMost, spaceTasks } from '@/lib/marketing/space-tasks'
import { goneMates, mktMates } from '@/lib/marketing/work-list'
import { officeToday } from '@/lib/office-time'
import { canDo } from '@/lib/permission-actions'
import { startRead } from '@/lib/start-read'
import Space from '@/components/mkt/space/Space'
import { homePage } from './_home'

export const dynamic = 'force-dynamic'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const staffOf = (v: unknown) => (typeof v === 'string' && UUID.test(v) ? v.toLowerCase() : null)
const monthOf = (v: unknown) => (typeof v === 'string' && /^20\d\d-(0[1-9]|1[0-2])$/.test(v) ? v : null)

/** By status or by week: whose — one's own; anybody's on the team for a manager, and for one who is not on it (the shared
 * login, a director) whoever has the most pressing work — and round which month. */
async function lanesPage(user: User, asked: string | null, month: string | null) {
  // Seen as somebody else: read only.
  const acts = !user.viewingAs
  const edit = acts && canDo(user, 'marketing', 'edit')
  const create = acts && canDo(user, 'marketing', 'create')
  const picks = canDo(user, 'marketing', 'manage')
  const manage = acts && picks
  const read = readWindow(month ? `${month}-01` : officeToday())
  const reading = startRead(readBoard(read))
  const lobby = startRead(readLobby())
  const camps = startRead(readCampaigns())
  const minutes = startRead(readMinutesList())
  const jar = await cookies()
  const now = new Date()
  let staff = picks ? asked : null
  if (!acts && !staff) {
    // Theirs, as it opens for them: the database would answer with the space of the login that looks.
    const seen = await reading
    staff = seen.team.find(p => p.user === user.id)?.id ?? (picks ? pressedMost(seen, now) ?? mktMates(seen)[0]?.id : null) ?? ''
  }
  const first = startRead(staff === '' ? Promise.resolve(NO_WORK) : readSpaceWork(staff, read.from))
  const board = await reading
  let work = await first
  if (!work) redirect('/marketing')
  if (picks && !staff && !board.team.some(p => p.id === board.me)) {
    // The database answered with the first name of the team.
    const most = pressedMost(board, now)
    if (most && most !== work.staff) work = (await readSpaceWork(most, read.from)) ?? work
  }
  const id = (acts ? board.me : board.team.find(p => p.user === user.id)?.id) ?? ''
  const mates = mktMates(board)
  const who = work.staff ?? ''
  const pets = (await lobby).find(x => x.staff === who)?.buddies
  // Not on the team (a director): called as on everything they do.
  const off = !!id && !board.team.some(p => p.id === id)
  const own = off ? (await readOwnName()).called : null
  return (
    <Space
      key={who}
      at={now.toISOString()}
      who={who}
      tasks={spaceTasks(board, work, { me: id, own: edit || create, manage }, now)}
      mates={mates}
      former={goneMates(board)}
      camps={(await camps).rows}
      minutes={minutesPicks((await minutes).rows)}
      can={{ create, link: edit || create }}
      viewer={{ id, edit, manage }}
      picks={picks}
      approveFor={work.approveFor}
      as={user.viewingAs && who === id ? mates.find(m => m.id === id)?.name ?? calledName(user.viewingAs.name) : null}
      self={off ? { id, name: calledName(own ?? user.name ?? '') || 'Me', hue: personHue(id), login: true } : null}
      month={month}
      read={read}
      by={jar.get(MKT_SPACE_COOKIE)?.value === 'week' ? 'week' : 'lane'}
      buddy={pets?.who[0] ? { kind: pets.who[0], name: pets.names[pets.who[0]] ?? '' } : null}
    />
  )
}

/** My Space — Marketing's first page (Marketing View v2, 2026-12-27 — notes 02 and 03): what one person has a part in, by
 * status or by week, `?who=<staff>` a manager's look at somebody else's — `?for=<staff>` at work in it for them —, `?month=YYYY-MM`
 * a month further than the eight ahead; and its Home, `?home=1`: `?home=park` the park with everybody (where it opens off Marketing's roster: one's own is
 * `?home=mine` then), `?visit=<staff>` a colleague's, `?chat=<staff>` one's chat with them, `?chat=team` the team's. */
export default async function MarketingMySpacePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requirePage('/marketing')
  // Its tab, My Space, asks no key of its own (every view's Overview): the page asks Marketing.
  const user = await requirePermission('marketing')
  const sp = await searchParams
  const visit = staffOf(sp.visit)
  const chat = sp.chat === 'team' ? LOBBY : staffOf(sp.chat)
  if (visit || chat || sp.home === '1' || sp.home === 'park' || sp.home === 'mine') return homePage(user, visit, chat)
  return lanesPage(user, staffOf(sp.who) ?? staffOf(sp[HELP]), monthOf(sp.month))
}
