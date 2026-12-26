import { requireActionOn, requireAuth, requirePage } from '@/lib/auth'
import { newTaskHref, taskLinks } from '@/lib/marketing/new-task-links'
import NewTaskAt from '@/components/mkt/newtask/NewTaskAt'
import WorkListRead from '@/components/mkt/work/WorkListRead'

export const dynamic = 'force-dynamic'

/** New Task by its address (Marketing View v2, 2026-12-27 — note 08): the window over the Work List. It opens with what the
 * address says: `?sub=<company code>&day=<due>&from=<Track ID>&campaign=<id>&minutes=<id>&sold=<billing line>&flow=<workflow>
 * &idea=<id>&draft=<id>` — on a page of Marketing's a link to it opens in place (newtask/NewTaskHost.tsx). */
export default async function MarketingNewTaskPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requirePage('/marketing/new')
  await requireActionOn('/marketing/new', 'marketing', 'create')
  const links = taskLinks(await searchParams)
  return (
    <>
      <WorkListRead user={await requireAuth()} />
      <NewTaskAt key={newTaskHref(links)} links={links} />
    </>
  )
}
