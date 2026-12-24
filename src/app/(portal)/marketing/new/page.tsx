import { mayActOn, requireActionOn, requirePage } from '@/lib/auth'
import { readBoard, readIdeas, readMinutesPicks, readNewDraft, readNewDrafts, readOptionLists, readProductPicks, readTask, readTemplatePicks } from '@/lib/marketing/server'
import { ideaBrief } from '@/lib/marketing/ideas'
import { newProjectKey, opensFrom } from '@/lib/marketing/task'
import { builderPeople } from '@/lib/marketing/tasks'
import NewProject from '@/components/mkt/newproject/NewProject'

export const dynamic = 'force-dynamic'

/** New Project — a quick task or a recurring one (Marketing · Create), or a 📦 product project (the manager's); the
 * manager adds Marketing's own clients here too (?add=1 opens the form — the sidebar's + Add subsidiary). Opened from
 * another project (?from=<Track ID> — ④-4c, the user's answer 23): it keeps that one as where it came from, for its
 * subsidiary unless another is picked. Kept as a draft while it is typed (mig 20261025211000): the viewer's drafts listed,
 * one opened by ?draft=<id>. From the Meeting Minutes page (?minutes=1) the task is written with
 * meeting minutes (②a-3): the templates published offered. From the Ideation Bank (?idea=<id>): the idea's words to start
 * with, for its subsidiary; the idea stays there. */
export default async function MarketingNewPage({ searchParams }: { searchParams: Promise<{ sub?: string; add?: string; from?: string; draft?: string; minutes?: string; idea?: string; day?: string }> }) {
  await requirePage('/marketing/new')
  await requireActionOn('/marketing/new', 'marketing', 'create')
  const sp = await searchParams
  const [board, manages, source, drafts, draft, minutesPicks, lists, bank, templates] = await Promise.all([
    readBoard(),
    mayActOn('/marketing/new', 'marketing', 'manage'),
    sp.from ? readTask(sp.from) : null,
    readNewDrafts(),
    sp.draft ? readNewDraft(sp.draft) : null,
    // The meeting minutes a task may be written with (②a-3).
    readMinutesPicks(),
    readOptionLists(),
    sp.idea ? readIdeas() : null,
    // The workflow templates a task may start from (2026-12-24).
    readTemplatePicks(),
  ])
  const idea = bank?.ideas.find(i => i.id === sp.idea) ?? null
  // The products on sale, for whoever may start a product project.
  const products = manages ? await readProductPicks() : null
  const { people, approvers } = builderPeople(board)
  // Never from a series' pattern — its runs are the work.
  const from = source && opensFrom(source.project)
    ? { id: source.project.id, trackId: source.project.trackId, title: source.project.title, sub: source.project.sub }
    : null
  const firstSub = sp.sub ? board.subs.find(x => x.code === sp.sub?.toUpperCase())?.id ?? null
    : from && board.subs.some(x => x.id === from.sub) ? from.sub
      : idea && board.subs.some(x => x.id === idea.sub) ? idea.sub : null
  // A day of the Calendar still to come (its "+").
  const dueDay = typeof sp.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(sp.day) && sp.day > board.today ? sp.day : null
  return (
    <NewProject
      key={newProjectKey(from?.id, sp.sub, sp.add, sp.minutes, idea?.id, dueDay)}
      today={board.today}
      dueDay={dueDay}
      me={board.me}
      subs={board.subs}
      people={people}
      approvers={approvers}
      holidays={board.holidays.map(h => h.day)}
      firstSub={firstSub}
      products={products}
      canAddSub={manages}
      addFirst={sp.add === '1'}
      from={from ? { id: from.id, trackId: from.trackId, title: from.title } : null}
      idea={idea ? { title: idea.title, brief: ideaBrief(idea) } : null}
      drafts={drafts}
      draft={draft}
      minutesPicks={minutesPicks}
      team={board.team}
      lists={lists}
      templates={templates}
      withMinutes={sp.minutes === '1'}
    />
  )
}
