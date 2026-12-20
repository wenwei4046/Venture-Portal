import { requirePage } from '@/lib/auth'
import { readBoard } from '@/lib/marketing/server'
import { NO_FILTER, peopleCards, trackTasks } from '@/lib/marketing/tracking'
import TeamWorkload from '@/components/mkt/team/TeamWorkload'

export const dynamic = 'force-dynamic'

/** Team Workload (2026-12-20): each person's tasks now and how full they are — read only, for everybody in Marketing. Who
 * finishes on time stays on the manager's Tracking Dashboard. */
export default async function TeamPage() {
  await requirePage('/marketing/team')
  const board = await readBoard()
  const tasks = trackTasks(board, new Date())
  const people = peopleCards(board, tasks, tasks, NO_FILTER)
    .map(({ id, name, role, capacity, load, loadLabel, loadTone }) => ({ id, name, role, capacity, load, loadLabel, loadTone }))
  return <TeamWorkload people={people} />
}
