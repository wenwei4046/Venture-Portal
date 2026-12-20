import { mayActOn, requirePage } from '@/lib/auth'
import { readContents } from '@/lib/marketing/server'
import ContentTracker from '@/components/mkt/content/ContentTracker'

export const dynamic = 'force-dynamic'

/** The Content Tracker (2026-12-20): Image Ads, Video Ads and Social Media followed after their tasks are done. */
export default async function ContentPage() {
  await requirePage('/marketing/content')
  const [book, create, edit] = await Promise.all([
    readContents(), mayActOn('/marketing/content', 'marketing', 'create'), mayActOn('/marketing/content', 'marketing', 'edit'),
  ])
  return <ContentTracker book={book} canWrite={create || edit} />
}
