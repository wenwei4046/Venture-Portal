import { mayActOn, requirePage } from '@/lib/auth'
import { readIdeas } from '@/lib/marketing/server'
import IdeationBank from '@/components/mkt/ideas/IdeationBank'

export const dynamic = 'force-dynamic'

/** The Ideation Bank (2026-12-20): ideas kept, searched, opened as a task. */
export default async function IdeasPage() {
  await requirePage('/marketing/ideas')
  const [data, create, edit, canOpen] = await Promise.all([
    readIdeas(), mayActOn('/marketing/ideas', 'marketing', 'create'), mayActOn('/marketing/ideas', 'marketing', 'edit'),
    mayActOn('/marketing/new', 'marketing', 'create'),
  ])
  return <IdeationBank data={data} canWrite={create || edit} canOpen={canOpen} />
}
