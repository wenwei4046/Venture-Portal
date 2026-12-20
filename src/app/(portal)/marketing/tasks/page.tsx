import { requirePage } from '@/lib/auth'
import { readBoard, readDoneTasks } from '@/lib/marketing/server'
import { runningTasks, taskTable } from '@/lib/marketing/task-table'
import AllTasks, { type AllTaskView } from '@/components/mkt/tasks/AllTasks'

export const dynamic = 'force-dynamic'

const VIEWS: readonly AllTaskView[] = ['project', 'mine', 'assigned', 'pending', 'done']

/** All Task (2026-12-20): every task running by project, the viewer's three views, and every finished one. */
export default async function AllTasksPage({ searchParams }: { searchParams: Promise<{ view?: string | string[] }> }) {
  await requirePage('/marketing/tasks')
  const [sp, board, done] = await Promise.all([searchParams, readBoard(), readDoneTasks(false)])
  const now = new Date()
  return <AllTasks running={runningTasks(board, now)} data={taskTable(board, now)} done={done} first={VIEWS.find(v => v === sp.view) ?? 'project'} />
}
